const express = require("express");
const router = express.Router();

const { requireAuth } = require("../middleware/auth");

const endpoint = process.env.VISION_URL;
const model = process.env.VISION_MODEL;
const key = process.env.VISION_KEY;

const fallbackModel =
  process.env.VISION_FALLBACK_MODEL || "gemini-flash-latest";

const busy = new Map();

const prompt = `
You are a medical device display transcription system.

Read the pulse oximeter shown in the photograph.

Instructions:
1. Identify oxygen saturation using labels such as SpO2 or %SpO2.
2. Identify pulse rate using labels such as PR, bpm, HR or Pulse.
3. Handle rotated images and different device layouts.
4. Ignore PI, perfusion index, battery indicators and waveforms.
5. Never assume oxygen is always on the left.
6. Never identify a reading based only on its numerical value.
7. Do not correct unusual or abnormal readings.
8. If a digit or label is unclear, return null for that field.
9. Do not guess missing digits.
10. If multiple devices are visible and ambiguous, return null.

Return only valid JSON in this format:

{
  "spo2": 98,
  "pulse": 82
}

Use integer numbers or null.
Do not include explanations or markdown.
`;

class ScanError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validateNumber(value, min, max) {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    return null;
  }

  if (!/^\d{1,3}$/.test(String(value).trim())) {
    return null;
  }

  const number = Number(value);

  if (!Number.isInteger(number)) {
    return null;
  }

  return number >= min && number <= max
    ? number
    : null;
}

function parse(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new ScanError(
      502,
      "The AI returned an empty response. Please retry."
    );
  }

  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  let data;

  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new ScanError(
      502,
      "The AI returned an invalid response. Please retry."
    );
  }

  if (!data || typeof data !== "object") {
    throw new ScanError(
      502,
      "Unexpected scanner response."
    );
  }

  return {
    spo2: validateNumber(data.spo2, 0, 100),
    pulse: validateNumber(data.pulse, 0, 999)
  };
}

function providerError(status) {
  switch (status) {
    case 400:
      return "Invalid Gemini request. Check the API key and model configuration.";

    case 401:
      return "Invalid API key.";

    case 403:
      return "Gemini access denied. Check API permissions.";

    case 404:
      return "The selected Gemini model or endpoint was not found.";

    case 413:
      return "Image is too large. Crop the display and retry.";

    case 429:
      return "API quota or rate limit reached. Please try later.";

    case 500:
      return "Gemini encountered an internal error.";

    case 502:
    case 503:
      return "Gemini is currently busy. Please try again shortly.";

    case 504:
      return "Gemini took too long to respond.";

    default:
      return `Vision provider returned HTTP ${status}.`;
  }
}

async function infer(image, selectedModel, signal) {
  console.log(`[OCR] Requesting ${selectedModel}`);

  const response = await fetch(endpoint, {
    method: "POST",

    redirect: "error",

    signal,

    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`
    },

    body: JSON.stringify({
      model: selectedModel,

      response_format: {
        type: "json_object"
      },

      messages: [
        {
          role: "user",

          content: [
            {
              type: "text",
              text: prompt
            },
            {
              type: "image_url",
              image_url: {
                url: image
              }
            }
          ]
        }
      ]
    })
  });

  console.log(`[OCR] HTTP ${response.status}`);

  if (!response.ok) {
    await response.body?.cancel();

    throw new ScanError(
      response.status,
      providerError(response.status)
    );
  }

  let data;

  try {
    data = await response.json();
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }

    throw new ScanError(
      502,
      "Gemini returned an unreadable response."
    );
  }

  const content =
    data?.choices?.[0]?.message?.content;

  return parse(content);
}

async function scanWithRetry(image, signal) {
  const models = [
    model,
    model,
    fallbackModel
  ];

  let lastError;

  for (let i = 0; i < models.length; i++) {
    signal.throwIfAborted();

    try {
      console.log(`[OCR] Attempt ${i + 1}`);

      const result = await infer(
        image,
        models[i],
        signal
      );

      return result;

    } catch (error) {
      lastError = error;

      if (signal.aborted) {
        throw error;
      }

      console.warn(
        `[OCR] Attempt failed: ${error.status || error.name}`
      );

      const retryable =
        [500, 502, 503, 504].includes(error.status) ||
        error.name === "TypeError";

      if (!retryable || i === models.length - 1) {
        throw error;
      }

      const delay = (i + 1) * 1000;

      console.log(`[OCR] Retrying in ${delay} ms`);

      await new Promise((resolve) => {
        setTimeout(resolve, delay);
      });
    }
  }

  throw lastError;
}

router.use(
  requireAuth("patient"),

  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  }
);

router.get("/", (req, res) => {
  let provider = "";

  try {
    provider = new URL(endpoint).hostname;
  } catch {
    provider = "";
  }

  res.json({
    enabled: Boolean(provider && model && key),
    provider
  });
});

router.post("/", async (req, res) => {
  if (!endpoint || !model || !key) {
    return res.status(503).json({
      error: "Scanner configuration is incomplete. Check .env."
    });
  }

  const images = req.body?.images;
  const image = images?.[0];

  if (
    !Array.isArray(images) ||
    typeof image !== "string" ||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)
  ) {
    return res.status(400).json({
      error: "Please select a valid image."
    });
  }

  const patientId = req.user.id;
  const previousScan = busy.get(patientId);

  if (
    previousScan &&
    Date.now() - previousScan.started < 40000
  ) {
    return res.status(429).json({
      error: "A scan is already running. Please wait."
    });
  }

  const scan = {
    started: Date.now()
  };

  busy.set(patientId, scan);

  const signal = AbortSignal.timeout(35000);

  console.log("[OCR] Scan started");

  try {
    const result = await scanWithRetry(
      image,
      signal
    );

    signal.throwIfAborted();

    if (
      result.spo2 === null &&
      result.pulse === null
    ) {
      return res.status(422).json({
        error:
          "Could not identify the readings. Retake the photo or enter them manually."
      });
    }

    console.log("[OCR] Scan completed");

    return res.json({
      spo2: result.spo2,
      pulse: result.pulse
    });

  } catch (error) {
    if (
      signal.aborted ||
      error.name === "TimeoutError" ||
      error.name === "AbortError"
    ) {
      console.warn("[OCR] Request timed out");

      return res.status(504).json({
        error:
          "Scanner timed out. Please retry or enter the readings manually."
      });
    }

    if (error instanceof ScanError) {
      console.warn(
        `[OCR] ${error.status} - ${error.message}`
      );

      // Avoid treating provider authentication failures
      // as expired CareConnect login sessions.
      const status =
        error.status === 401 || error.status === 403
          ? 502
          : error.status;

      return res.status(status).json({
        error: error.message
      });
    }

    console.error(
      "[OCR] Connection error:",
      error.cause?.code || error.name
    );

    return res.status(502).json({
      error:
        "Could not connect to the vision service. Check your internet connection."
    });

  } finally {
    if (busy.get(patientId) === scan) {
      busy.delete(patientId);
    }

    console.log("[OCR] Scan lock released");
  }
});

module.exports = {
  path: "/scan",
  router,
  parse
};