# Dhokha Roko (धोखा रोको)

Voice-first, mobile-first scam shield PWA for India across 22 scheduled languages + Hinglish + English.

## Features
- **Zero-build static PWA**: Works directly on GitHub Pages and installs onto Android & iOS phones.
- **24 languages in native scripts**: Hindi default, plus Assamese, Bengali, Bodo, Dogri, Gujarati, Hinglish, English, Kannada, Kashmiri, Konkani, Maithili, Malayalam, Manipuri, Marathi, Nepali, Odia, Punjabi, Sanskrit, Santali, Sindhi, Tamil, Telugu, and Urdu.
- **Plain-code rules engine**: Edit `rules.json` to adjust weights/thresholds for Digital Arrest, Fake KYC, and UPI Collect scams.
- **Configurable helplines**: Edit `config.json` to update `1930` or other helpline fields.
- **Privacy first**: No audio, transcripts, or numbers are saved after the session; OTP/PIN/Aadhaar/bank/phone numbers are immediately redacted.
- **10 Demo scenarios**: Built-in 6 scam + 4 normal scenarios work without a microphone.

## Run with Docker (one command)
```bash
docker compose up --build
```
Then open http://localhost:3000. No keys and no `.env` file are needed. To enable the optional LLM helper, paste a key into the app's "Use for this session" box (kept in memory only) or see `.env.example`.

## Run without Docker
Any static server works, for example `python3 -m http.server 3000`.
