// proxy.js
const express = require("express");
const axios = require("axios");
const https = require("https");

const app = express();

const SAP_URL = "https://112.196.183.89:44306/sap/opu/odata/sap/ZTEST_1_CDS/ZTEST_1?$format=json";
const USERNAME = "user0"; // replace
const PASSWORD = "happy123"; // replace

app.get("/odata", async (req, res) => {
  try {
    const response = await axios.get(SAP_URL, {
      auth: { username: USERNAME, password: PASSWORD },
      httpsAgent: new https.Agent({ rejectUnauthorized: false })
    });

    res.setHeader("Access-Control-Allow-Origin", "*"); // allow browser to fetch
    res.json(response.data);
  } catch (error) {
    console.error("SAP fetch error:", error.message);
    res.status(500).json({ error: error.message });
  }
});

app.listen(3000, () => console.log("✅ Proxy running at http://localhost:3000/odata"));