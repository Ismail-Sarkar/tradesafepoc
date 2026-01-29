const axios = require("axios");
const qs = require("qs");

const TRADESAFE_CLIENT_ID = process.env.TRADESAFE_CLIENT_ID;
const TRADESAFE_CLIENT_SECRET = process.env.TRADESAFE_CLIENT_SECRET;
const TRADESAFE_AUTH_URL = "https://auth.tradesafe.co.za/oauth/token";

let cachedToken = null;
let tokenExpiresAt = null;

const getTradesafeAuthToken = async () => {
  // reuse token if still valid
  if (cachedToken && tokenExpiresAt && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const data = qs.stringify({
    grant_type: "client_credentials",
  });

  const basicAuth = Buffer.from(
    `${TRADESAFE_CLIENT_ID}:${TRADESAFE_CLIENT_SECRET}`,
  ).toString("base64");

  try {
    const response = await axios.post(TRADESAFE_AUTH_URL, data, {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basicAuth}`,
      },
    });

    const tokenData = response.data;

    cachedToken = tokenData;
    tokenExpiresAt = Date.now() + (tokenData.expires_in - 60) * 1000; // 60s buffer

    console.log(
      "Auth token obtained:",
      tokenData.access_token.substring(0, 20) + "...",
    );
    return cachedToken;
  } catch (error) {
    console.error(
      "Tradesafe Auth Error:",
      error.response?.data || error.message,
    );
    throw new Error("Failed to fetch Tradesafe auth token");
  }
};

module.exports = {
  getTradesafeAuthToken,
};
