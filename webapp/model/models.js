sap.ui.define([
    "sap/ui/model/json/JSONModel",
    "sap/ui/Device"
], function (JSONModel, Device) {
    "use strict";

    return {
        // Standard Device Model (for responsiveness)
        createDeviceModel: function () {
            var oModel = new JSONModel(Device);
            oModel.setDefaultBindingMode("OneWay");
            return oModel;
        },

        // Dummy data model loader
        createDummyDataModel: function () {
            var oDummyModel = new JSONModel();
            oDummyModel.loadData("model/dummy.json");
            return oDummyModel;
        }
    };
});
