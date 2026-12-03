import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '6mb' }));

  app.get('/api/ambient-temp', async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
      ) {
        res.status(400).json({ error: 'Valid GPS latitude and longitude are required.' });
        return;
      }

      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        lat.toFixed(5)
      )}&longitude=${encodeURIComponent(lon.toFixed(5))}&current=temperature_2m&timezone=auto`;

      const weatherRes = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });

      if (!weatherRes.ok) {
        res.status(502).json({ error: 'Live weather service temporarily unavailable.' });
        return;
      }

      const data = (await weatherRes.json()) as {
        current?: { temperature_2m?: number; time?: string };
      };
      const temp = data.current?.temperature_2m;

      if (typeof temp !== 'number' || !Number.isFinite(temp)) {
        res.status(502).json({ error: 'Ambient temperature unavailable for current GPS coordinates.' });
        return;
      }

      res.json({
        temperatureC: Number(temp.toFixed(1)),
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6)),
        observedAt: data.current?.time ?? new Date().toISOString(),
        source: 'Live GPS Weather',
      });
    } catch (error) {
      console.error('Ambient temp lookup error:', error);
      res.status(500).json({ error: 'Unable to fetch live ambient temperature right now.' });
    }
  });

  app.post('/api/scan-nameplate', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.length < 20) {
        res.status(400).json({ error: 'A valid captured nameplate image is required.' });
        return;
      }
      if (imageBase64.length > 5_500_000) {
        res.status(413).json({ error: 'Captured image is too large. Please retake closer to the label.' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/jpeg';

      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: imageBase64,
              },
            },
            {
              text:
                'Inspect this HVAC equipment nameplate, rating label, or barcode sticker. ' +
                'Extract the exact Model Number, Serial Number, Brand/Manufacturer, Cooling Capacity (TR / HP / kW / BTU), ' +
                'and Refrigerant Type (e.g. R-410A, R-32, R-134a, R-407C, R-22) if visible. ' +
                'Preserve exact alphanumeric characters and hyphens for model and serial numbers without guessing unreadable characters. ' +
                'Return empty strings for any field not clearly visible in the image.',
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              modelNumber: {
                type: Type.STRING,
                description: 'Exact equipment model number / product code from the nameplate.',
              },
              serialNumber: {
                type: Type.STRING,
                description: 'Exact equipment serial number (S/N, SER NO, MFG NO) from the nameplate.',
              },
              brand: {
                type: Type.STRING,
                description: 'Manufacturer or brand name (e.g., Daikin, Carrier, Trane, Blue Star).',
              },
              capacity: {
                type: Type.STRING,
                description: 'Cooling capacity if printed (e.g., 16 HP, 5.5 TR, 18000 BTU/h).',
              },
              refrigerantType: {
                type: Type.STRING,
                description: 'Refrigerant type if printed (e.g., R-410A, R-32, R-134a, R-407C).',
              },
              confidence: {
                type: Type.STRING,
                description: 'Extraction confidence level: high, medium, or low.',
              },
              notes: {
                type: Type.STRING,
                description: 'Short diagnostic note if text was blurry, glare-obscured, or not a nameplate.',
              },
            },
            required: [
              'modelNumber',
              'serialNumber',
              'brand',
              'capacity',
              'refrigerantType',
              'confidence',
              'notes',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        modelNumber?: string;
        serialNumber?: string;
        brand?: string;
        capacity?: string;
        refrigerantType?: string;
        confidence?: string;
        notes?: string;
      };

      res.json({
        modelNumber: (parsed.modelNumber ?? '').trim().slice(0, 100),
        serialNumber: (parsed.serialNumber ?? '').trim().slice(0, 100),
        brand: (parsed.brand ?? '').trim().slice(0, 100),
        capacity: (parsed.capacity ?? '').trim().slice(0, 60),
        refrigerantType: (parsed.refrigerantType ?? '').trim().slice(0, 40),
        confidence:
          parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
            ? parsed.confidence
            : 'medium',
        notes: (parsed.notes ?? '').trim().slice(0, 240),
      });
    } catch (error) {
      console.error('Nameplate scan error:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to analyze nameplate image.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-client-ws-in-middleware-mode',
          enforce: 'post',
          transform(code, id) {
            if (
              id.endsWith('/vite/dist/client/client.mjs') ||
              id === '/@vite/client'
            ) {
              return code.replace(
                'const createWebSocketModuleRunnerTransport = (options) => {',
                'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, disconnect() {}, send() {} }); const _disabledWsTransport = (options) => {'
              );
            }
            return undefined;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`GROMOS INDIA server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
