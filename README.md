# Vellum API

Stores hosts, one-time purchases, invites, greetings, and uploaded media in MongoDB. The site is in [invites](https://github.com/vishnupv1/invites).

```bash
cp .env.example .env
npm install
npm run dev
```

MongoDB must already be running at the URI in `.env` (default `mongodb://127.0.0.1:27017/vellum`).

Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to `.env` (and to the deployed environment). The API creates Razorpay orders and verifies successful payments before recording a purchase; card details are handled by Razorpay Checkout.

Set `ADMIN_PASSWORD` to log in to the admin account with a password. Without it the API still starts, but leaves the admin account alone and refuses the old default password.

The API listens on port 4010.

## Tests

Run these against a local MongoDB only. `src/config.ts` reads `.env`, so set both `MONGODB_URI` and `MONGODB_OG_URI` to the local database first.

```bash
TRUST_FORWARDED_ADDRESS=1 npm start
node --test test/regression.test.mjs
TEST_MONGO_URL=mongodb://127.0.0.1:27017 node --test test/admin-password.test.mjs
node --import tsx --test test/serverless.test.mjs
TEST_MONGO_URL=mongodb://127.0.0.1:27017 node --import tsx --test test/catalog.test.mjs
```
