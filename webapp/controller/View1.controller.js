sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageToast",
    "sap/ui/model/json/JSONModel",
    "sap/m/ColumnListItem",
    "sap/m/Text",
    "sap/m/ObjectNumber",
    "sap/ui/model/type/Float",
    "sap/ui/model/type/Date",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Select",
    "sap/m/MultiComboBox",
    "sap/m/DateRangeSelection",
    "sap/m/Input",
    "sap/m/Label",
    "sap/m/VBox",
    "sap/m/ScrollContainer",
    "sap/m/HBox",
    "sap/ui/core/Item"
], function (
    Controller, MessageToast, JSONModel, ColumnListItem, Text, ObjectNumber,
    TypeFloat, TypeDate, Filter, FilterOperator,
    Dialog, Button, Select, MultiComboBox, DateRangeSelection, Input, Label,
    VBox, ScrollContainer, HBox, Item
) {
    "use strict";

    return Controller.extend("project1.controller.View1", {
        onInit: function () {
            this.byId("tableScrollContainer").setVisible(false);
            this.byId("persistentFilterBar").setVisible(false);
            this.byId("chartsIframe").setVisible(false);
            this.byId("recordCounterBar").setVisible(false);
            
            // Initialize an empty JSON Model
            this.getView().setModel(new JSONModel({ results: [] }), "sales");
            
            this._quickFilters = {};
            this._filterDialog = null;
            this._oSortDialog = null;
            this._oColumnSelect = null;
            this._totalRecords = 0;
        },

        onShowData: function () {
            var that = this;
            var oTable = this.byId("salesTable");
            var oContainer = this.byId("tableScrollContainer");

            // Show busy indicator
            sap.ui.core.BusyIndicator.show();

            // ✅ DIRECT FETCH: Bypasses the $metadata 404 error
            // Uses relative path so it works on the SAP Server
            fetch("/sap/opu/odata/sap/ZTEST_1_CDS/ZTEST_1", {
                headers: {
                    "Accept": "application/json"
                }
            })
            .then(function(response) {
                if (!response.ok) {
                    throw new Error("HTTP error! status: " + response.status);
                }
                return response.json();
            })
            .then(function(data) {
                // Hide busy indicator
                sap.ui.core.BusyIndicator.hide();

                // Handle SAP OData V2 structure (d.results) or V4 (value)
                var aRaw = data.d ? (data.d.results || data.d) : (data.value || []);
                
                if (!aRaw || !aRaw.length) {
                    MessageToast.show("No data received from SAP.");
                    return;
                }
                
                // Process the data
                var aData = aRaw.map(function(o) {
                    return {
                        ...o,
                        SalesDocument: parseInt(o.SalesDocument, 10) || 0,
                        TotalAmount: parseFloat(o.TotalAmount) || 0,
                        profit: parseFloat(o.profit) || 0,
                        Cost: parseFloat(o.Cost) || 0,
                        // Clean OData Date format /Date(123456789)/
                        CreationDate: o.CreationDate ? new Date(parseInt(o.CreationDate.match(/\d+/)[0])) : null
                    };
                });
                
                that.getView().getModel("sales").setData({ results: aData });
                
                // --- Dynamic Column Creation ---
                var aKeys = Object.keys(aData[0]).filter(function(k) {
                    return k !== "__metadata";
                });
                
                oTable.removeAllColumns();
                aKeys.forEach(function(k) {
                    oTable.addColumn(new sap.m.Column({
                        header: new Text({ text: k.toUpperCase() })
                    }));
                });
                
                var aCells = aKeys.map(function(key) {
                    if (key === "TotalAmount" || key === "profit" || key === "Cost") {
                        return new ObjectNumber({
                            number: { 
                                path: "sales>" + key, 
                                type: new TypeFloat({ minFractionDigits: 3, maxFractionDigits: 3 }) 
                            },
                            unit: "{sales>Currency}"
                        });
                    }
                    if (key.includes("Date") || key === "CreationDate") {
                        return new Text({ 
                            text: { 
                                path: 'sales>' + key, 
                                type: new TypeDate({ style: "medium" }) 
                            } 
                        });
                    }
                    if (key === "SalesDocument") {
                        return new Text({ 
                            text: { 
                                path: 'sales>SalesDocument', 
                                formatter: function(v) { return v ? v.toString() : ""; } 
                            } 
                        });
                    }
                    return new Text({ text: "{sales>" + key + "}" });
                });
                
                oTable.bindItems({
                    path: "sales>/results",
                    template: new ColumnListItem({ cells: aCells })
                });

                oTable.setGrowing(true);
                oTable.setGrowingThreshold(30);
                oContainer.setVisible(true);

                that._totalRecords = aData.length;
                that._createQuickFilterBar(aData, aKeys);
                that.byId("recordCounterBar").setVisible(true);
                that._updateRecordCounter();
                
                MessageToast.show("Successfully fetched " + aData.length + " records.");
            })
            .catch(function(error) {
                sap.ui.core.BusyIndicator.hide();
                console.error("Fetch Error:", error);
                MessageToast.show("Failed to load data. Error: " + error.message);
            });
        },

        // --- Helper Functions (Keep these exactly as they are) ---
        _createQuickFilterBar: function(aData, aHeaders) { var that = this; var oContainer = this.byId("quickFilterContainer"); var oFilterBar = this.byId("persistentFilterBar"); oContainer.destroyItems(); this._quickFilters = {}; var aFilterableFields = this._selectBestFilterColumns(aData, aHeaders); aFilterableFields.forEach(function(sKey) { var sampleValue = aData[0][sKey]; var isDateField = that._isDateColumn(sKey, sampleValue); var oFilterControl; if (isDateField) { oFilterControl = new DateRangeSelection({ width: "220px", placeholder: "Select " + sKey + " range", change: function() { that._applyQuickFilters(); that._updateRecordCounter(); } }); } else { var aValues = aData.map(function(r) { return r[sKey]; }).filter(function(v) { return v != null && v !== ""; }).filter(function(v, i, self) { return self.indexOf(v) === i; }).slice(0, 50).sort(); oFilterControl = new MultiComboBox({ width: "220px", placeholder: "Filter " + sKey, items: aValues.map(function(v) { return new Item({ key: v.toString(), text: v.toString() }); }), selectionChange: function() { that._applyQuickFilters(); that._updateRecordCounter(); } }); } var oLabel = new Label({ text: sKey, design: "Bold", class: "sapUiTinyMarginEnd", width: "100px" }); var oRemoveBtn = new Button({ icon: "sap-icon://sys-cancel", type: "Transparent", tooltip: "Remove " + sKey + " filter", press: function() { that._removeQuickFilter(sKey); } }).addStyleClass("sapUiTinyMarginBegin"); var oFilterChip = new HBox({ alignItems: "Center", class: "sapUiSmallMarginEnd sapUiSmallMarginBottom", items: [oLabel, oFilterControl, oRemoveBtn] }); oContainer.addItem(oFilterChip); that._quickFilters[sKey] = oFilterControl; }); oFilterBar.setVisible(Object.keys(this._quickFilters).length > 0); },
        _selectBestFilterColumns: function(aData, aHeaders) { var that = this; var aAnalyzedColumns = []; var aValidHeaders = aHeaders.filter(function(key) { return key !== "__metadata"; }); aValidHeaders.forEach(function(sKey) { var aValues = aData.map(function(r) { return r[sKey]; }); var uniqueCount = aValues.filter(function(v, i, self) { return v != null && v !== "" && self.indexOf(v) === i; }).length; var sampleValue = aData[0][sKey]; var isDate = that._isDateColumn(sKey, sampleValue); var score = 0; if (isDate) { score = 1000; } else if (uniqueCount >= 2 && uniqueCount <= 100) { score = 500 - Math.abs(uniqueCount - 10); } else if (uniqueCount > 100) { score = 200 / uniqueCount; } aAnalyzedColumns.push({ key: sKey, uniqueCount: uniqueCount, score: score, isDate: isDate }); }); aAnalyzedColumns.sort(function(a, b) { return b.score - a.score; }); return aAnalyzedColumns.slice(0, 5).map(function(col) { return col.key; }); },
        _updateRecordCounter: function() { var oBinding = this.byId("salesTable").getBinding("items"); if (!oBinding) return; var filteredCount = oBinding.getLength(); var oCounter = this.byId("recordCounter"); var oFilterIndicator = this.byId("filterIndicator"); if (oCounter) { oCounter.setNumber(filteredCount); oCounter.setState(filteredCount === this._totalRecords ? "None" : "Success"); } if (oFilterIndicator) { if (filteredCount < this._totalRecords) { oFilterIndicator.setText("(filtered from " + this._totalRecords + " total)"); } else { oFilterIndicator.setText("(total)"); } } },
        _isDateColumn: function(sKey, sampleValue) { if (sKey.toLowerCase().indexOf('date') !== -1) { return true; } if (sampleValue instanceof Date) { return true; } if (typeof sampleValue === "string" && /\d{4}-\d{2}-\d{2}/.test(sampleValue)) { return true; } return false; },
        _updateFilterCount: function() { var that = this; var activeCount = 0; Object.keys(this._quickFilters).forEach(function(key) { var oCtrl = that._quickFilters[key]; if (oCtrl instanceof DateRangeSelection) { var from = oCtrl.getDateValue(); var to = oCtrl.getSecondDateValue(); if (from || to) { activeCount++; } } else if (oCtrl.getSelectedKeys && oCtrl.getSelectedKeys().length > 0) { activeCount++; } }); var oFilterCount = this.byId("filterCount"); if (oFilterCount) { oFilterCount.setNumber(activeCount); oFilterCount.setState(activeCount > 0 ? "Success" : "None"); } },
        _applyQuickFilters: function() { var that = this; var aFilters = []; Object.keys(this._quickFilters).forEach(function(key) { var oCtrl = that._quickFilters[key]; if (oCtrl instanceof DateRangeSelection) { var from = oCtrl.getDateValue(); var to = oCtrl.getSecondDateValue(); if (from || to) { aFilters.push(new Filter(key, FilterOperator.BT, from || new Date(0), to || new Date())); } } else if (oCtrl.getSelectedKeys && oCtrl.getSelectedKeys().length > 0) { aFilters.push(new Filter({ filters: oCtrl.getSelectedKeys().map(function(v) { return new Filter(key, FilterOperator.EQ, v); }), and: false })); } }); var oBinding = this.byId("salesTable").getBinding("items"); if (oBinding) { oBinding.filter(aFilters.length > 0 ? aFilters : []); } this._updateRecordCounter(); },
        _removeQuickFilter: function(sKey) { var oCtrl = this._quickFilters[sKey]; if (oCtrl) { if (oCtrl instanceof MultiComboBox) { oCtrl.setSelectedKeys([]); oCtrl.fireSelectionChange(); } else if (oCtrl instanceof DateRangeSelection) { oCtrl.setDateValue(null); oCtrl.setSecondDateValue(null); oCtrl.fireChange(); } this._applyQuickFilters(); this._updateRecordCounter(); MessageToast.show(sKey + " filter cleared"); } },
        onClearAllQuickFilters: function() { var that = this; Object.keys(this._quickFilters).forEach(function(key) { var oCtrl = that._quickFilters[key]; if (oCtrl instanceof MultiComboBox) { oCtrl.setSelectedKeys([]); } else if (oCtrl instanceof DateRangeSelection) { oCtrl.setDateValue(null); oCtrl.setSecondDateValue(null); } }); this._applyQuickFilters(); this._updateRecordCounter(); MessageToast.show("All quick filters cleared"); },
        onFilterButtonPress: function () { var that = this; var oModel = this.getView().getModel("sales"); if (!oModel || !oModel.getData() || !oModel.getData().results || !oModel.getData().results.length) { MessageToast.show("Please fetch data first!"); return; } var aData = oModel.getData().results; var aHeaders = Object.keys(aData[0]).filter(function(k) { return k !== "__metadata"; }); if (this._filterDialog) { this._filterDialog.destroy(); } var oContent = new VBox({ class: "sapUiLargeMargin" }); var oFilters = {}; aHeaders.forEach(function(sKey) { var sampleValue = aData[0][sKey]; var oControl, oSection; var isDateField = sKey.toLowerCase().indexOf("date") !== -1 || sampleValue instanceof Date || (typeof sampleValue === "string" && /\d{4}-\d{2}-\d{2}/.test(sampleValue)); if (isDateField) { var oDateRange = new DateRangeSelection({ width: "100%", placeholder: "Select date range..." }); var oQuick = new Select({ width: "100%", items: [ new Item({ key: "", text: "Custom Range" }), new Item({ key: "7", text: "Last 7 Days" }), new Item({ key: "30", text: "Last 30 Days" }), new Item({ key: "90", text: "Last 3 Months" }), new Item({ key: "180", text: "Last 6 Months" }), new Item({ key: "365", text: "Last 12 Months" }) ], change: function(oEvt) { var days = oEvt.getParameter("selectedItem").getKey(); if (!days) return; var today = new Date(); var from = new Date(); from.setDate(today.getDate() - parseInt(days)); oDateRange.setDateValue(from); oDateRange.setSecondDateValue(today); } }); oSection = new VBox({ items: [ new Label({ text: sKey, class: "sapUiMediumMarginTop sapUiSmallMarginBottom sapUiBold" }), new Label({ text: "Quick Selection", class: "sapUiTinyMarginBottom" }), oQuick, new Label({ text: "Custom Range", class: "sapUiSmallMarginTop sapUiTinyMarginBottom" }), oDateRange ] }).addStyleClass("sapUiMediumMarginBeginEnd sapUiLargeMarginBottom"); oFilters[sKey] = { type: "date", control: oDateRange }; } else if (typeof sampleValue === "string" || typeof sampleValue === "number") { var aValues = aData .map(function(r) { return r[sKey]; }) .filter(function(v) { return v !== null && v !== undefined && v !== ""; }) .filter(function(v, i, self) { return self.indexOf(v) === i; }) .sort(); oControl = new MultiComboBox({ width: "100%", placeholder: "Select " + sKey + "...", items: aValues.map(function(v) { return new Item({ key: v.toString(), text: v.toString() }); }) }); oSection = new VBox({ items: [ new Label({ text: sKey, class: "sapUiMediumMarginTop sapUiSmallMarginBottom sapUiBold" }), oControl ] }).addStyleClass("sapUiMediumMarginBeginEnd sapUiLargeMarginBottom"); oFilters[sKey] = { type: "multi", control: oControl }; } if (oSection) { oContent.addItem(oSection); } }); this._filterDialog = new Dialog({ title: "Advanced Filter", icon: "sap-icon://filter", contentWidth: "620px", contentHeight: "780px", stretch: sap.ui.Device.system.phone, content: new ScrollContainer({ height: "100%", vertical: true, content: oContent }), beginButton: new Button({ text: "Apply Filters", type: "Emphasized", icon: "sap-icon://accept", press: function() { that._applyFilters(oFilters); that._filterDialog.close(); } }), endButton: new Button({ text: "Clear All", icon: "sap-icon://decline", press: function() { Object.keys(oFilters).forEach(function(key) { var oFilter = oFilters[key]; var ctrl = oFilter.control; if (ctrl.clearSelection) { ctrl.clearSelection(); } else if (ctrl.setDateValue) { ctrl.setDateValue(null); ctrl.setSecondDateValue(null); } }); that._applyFilters(oFilters); } }), afterClose: function() { that._filterDialog.destroy(); that._filterDialog = null; } }); this.getView().addDependent(this._filterDialog); this._filterDialog.open(); },
        _applyFilters: function(oFilters) { var that = this; var oBinding = this.byId("salesTable").getBinding("items"); var aFilters = []; Object.keys(oFilters).forEach(function(key) { var o = oFilters[key]; var ctrl = o.control; if (o.type === "date") { var from = ctrl.getDateValue(); var to = ctrl.getSecondDateValue(); if (from || to) { from = from || new Date(0); to = to || new Date(); to.setHours(23, 59, 59, 999); aFilters.push(new Filter(key, FilterOperator.BT, from, to)); } } else if (o.type === "multi" && ctrl.getSelectedKeys && ctrl.getSelectedKeys().length > 0) { aFilters.push(new Filter({ filters: ctrl.getSelectedKeys().map(function(v) { return new Filter(key, FilterOperator.EQ, v); }), and: false })); } }); oBinding.filter(aFilters.length > 0 ? aFilters : []); this._updateRecordCounter(); MessageToast.show(aFilters.length > 0 ? aFilters.length + " filter(s) applied" : "All filters cleared"); },
        onCsvButtonPress: function () { var oTable = this.byId("salesTable"); var oBinding = oTable.getBinding("items"); if (!oBinding || oBinding.getLength() === 0) { MessageToast.show("No data to export!"); return; } var aContexts = oBinding.getCurrentContexts(); if (aContexts.length === 0) { MessageToast.show("No data matches current filters!"); return; } var aData = aContexts.map(function(ctx) { return ctx.getObject(); }); var aHeaders = Object.keys(aData[0]).filter(function(k) { return k !== "__metadata"; }); var sCsv = aHeaders.join(",") + "\n"; aData.forEach(function(row) { var aRow = aHeaders.map(function(h) { var val = row[h]; if (val instanceof Date) { val = val.toLocaleDateString(); } if (val == null) { val = ""; } if (typeof val === "string" && (val.indexOf(",") !== -1 || val.indexOf('"') !== -1)) { val = '"' + val.replace(/"/g, '""') + '"'; } return val; }); sCsv += aRow.join(",") + "\n"; }); var blob = new Blob([sCsv], { type: "text/csv;charset=utf-8;" }); var url = URL.createObjectURL(blob); var link = document.createElement("a"); link.href = url; link.download = "sales_data_filtered_" + new Date().getTime() + ".csv"; document.body.appendChild(link); link.click(); document.body.removeChild(link); MessageToast.show("Exported " + aData.length + " filtered record(s) successfully!"); },
        onSortButtonPress: function () { var that = this; var oModel = this.getView().getModel("sales"); if (!oModel || !oModel.getData() || !oModel.getData().results || !oModel.getData().results.length) { MessageToast.show("No data to sort!"); return; } var aHeaders = Object.keys(oModel.getData().results[0]).filter(function(k) { return k !== "__metadata"; }); if (this._oSortDialog) { this._oSortDialog.destroy(); } this._oColumnSelect = new Select({ width: "100%", items: aHeaders.map(function(k) { return new Item({ key: k, text: k.toUpperCase() }); }) }); var oOrderGroup = new sap.m.RadioButtonGroup({ columns: 2, selectedIndex: 0, buttons: [ new sap.m.RadioButton({ text: "Ascending" }), new sap.m.RadioButton({ text: "Descending" }) ] }); this._oSortDialog = new Dialog({ title: "Sort Data", contentWidth: "400px", content: new VBox({ items: [ new Label({ text: "Sort by Column:" }), this._oColumnSelect, new Label({ text: "Order:", class: "sapUiSmallMarginTop" }), oOrderGroup ] }), beginButton: new Button({ text: "Sort", type: "Emphasized", press: function() { var col = that._oColumnSelect.getSelectedKey(); var desc = oOrderGroup.getSelectedIndex() === 1; that._performSort(col, desc); that._oSortDialog.close(); } }), endButton: new Button({ text: "Cancel", press: function() { that._oSortDialog.close(); } }), afterClose: function() { that._oSortDialog.destroy(); that._oSortDialog = null; } }); this.getView().addDependent(this._oSortDialog); this._oSortDialog.open(); },
        _performSort: function(sColumn, bDescending) { var oModel = this.getView().getModel("sales"); var aData = oModel.getData().results.slice(); aData.sort(function(a, b) { var A = a[sColumn], B = b[sColumn]; if (A instanceof Date && B instanceof Date) { return bDescending ? B - A : A - B; } if (typeof A === "number" && typeof B === "number") { return bDescending ? B - A : A - B; } A = String(A || "").toLowerCase(); B = String(B || "").toLowerCase(); return bDescending ? B.localeCompare(A) : A.localeCompare(B); }); oModel.setData({ results: aData }); MessageToast.show(" Sorted by " + sColumn.toUpperCase() + " (" + (bDescending ? "descending" : "ascending") + ")"); },
        onShowCharts: function () { var oIframe = this.byId("chartsIframe"); var sPlatform = this.byId("platformSelect").getSelectedKey(); if (oIframe.getVisible()) { oIframe.setVisible(false); oIframe.setContent(""); MessageToast.show("Charts hidden"); return; } var sContent = ""; if (sPlatform === "powerbi") { sContent = "<iframe width='1800' height='650' src='https://app.powerbi.com/reportEmbed?reportId=5d2bd24b-7616-4a19-b165-19c3f754400b&autoAuth=true&ctid=0720969f-20ce-4c72-80c8-2ce8eb901fbb' frameborder='0' allowFullScreen='true'></iframe>"; } else if (sPlatform === "tableau") { sContent = "<iframe width='1800' height='650' src='https://public.tableau.com/views/sales_17636327177580/Dashboard1?:embed=y&:showVizHome=no' frameborder='0' allowFullScreen='true'></iframe>"; } else if (sPlatform === "databricks") { sContent = "<iframe width='1800' height='650' src='https://dbc-17ed4790-9065.cloud.databricks.com/embed/dashboardsv3/01f0c46d0ace12808dbaeff235da971e?o=2133649452562581' frameborder='0' allowFullScreen='true'></iframe>"; } if (!sContent) { MessageToast.show("No chart available for selected platform"); return; } oIframe.setContent(sContent); oIframe.setVisible(true); MessageToast.show(sPlatform.toUpperCase() + " Dashboard Loaded"); },
        onOpenDashboard: function () { var urls = { powerbi: "https://app.powerbi.com/", tableau: "https://public.tableau.com/", sac: "https://www.sap.com/products/analytics-cloud.html", databricks: "https://databricks.com/" }; var key = this.byId("platformSelect").getSelectedKey(); if (urls[key]) { window.open(urls[key], "_blank"); MessageToast.show(key.toUpperCase() + " opened in new tab"); } }
    });
});