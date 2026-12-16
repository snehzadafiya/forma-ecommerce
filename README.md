# Forma

Forma is a local e-commerce application built with React, Express, Node.js and MongoDB. Shoppers can search 18 products, save favourites, manage a bag and track orders. Store managers can edit stock and prices and update fulfilment status. The catalogue uses Indian rupees.

![Halo headphones](public/hero.webp)

## Quick start

Install Node.js 24 with npm. Run these commands in the directory containing `package.json`.

```sh
npm ci
npm run local
```

Open [Forma](http://127.0.0.1:4174) when the terminal says the store is running. With no configuration the launcher downloads MongoDB if needed and starts a local replica set. Demo data persists in `.data/mongo-local`.

On Windows, double-click **Start Forma.cmd** to install missing dependencies, build the client and open the store. If PowerShell blocks npm scripts, use `npm.cmd`. Stop the app and database with **Stop Forma.cmd**, Ctrl+C or `npm run local:stop` from another terminal.

## Shopping and administration

1. Save the Frame X1 Camera. Open **For you** to see similar products and which item contributed most to each recommendation.
2. Add a product to the bag. At checkout, create a shopper account. The guest bag and favourites carry over after sign-in.
3. Place a demo order and open **My orders**. Simulated checkout never takes a payment or arranges shipping.
4. Choose **Admin dashboard** in the footer to switch to the local demo manager. Find the order, mark it packed, then change a stock count under **Inventory**.

These steps describe the unconfigured demo. With Stripe or Atlas configured, sign in using a manager account for administration.

## Server configuration

| Command | Behaviour |
| --- | --- |
| `npm run local` | Builds the client, reads `.env` and starts the store and its Stripe listener when configured. |
| `npm run demo` | Alias for `npm run local`. |
| `npm run build` | Bundles React and copies images and fonts into `dist/client`. |
| `npm start` | Serves an existing build using `.env`. |

If you have no `.env`, copy `.env.example` to `.env` before configuring payments or Atlas. Use the exact address in `APP_URL`. Keep credentials and database files out of version control.

### MongoDB

Set `MONGODB_URI` to a replica set connection string including the database name. The local launcher uses `forma` for Atlas URLs with no database name. Allow the current IP in Atlas. On Windows the launcher uses Windows DNS for Atlas. Set `FORMA_SQLITE_FALLBACK=1` only for local development if you want to use SQLite when Atlas is unreachable. Stripe without a configured database also uses SQLite. Check the startup message to see the active database. Accounts and orders in `.data/forma.sqlite` do not sync to Atlas.

To use the development database in Docker, run `docker compose up -d --wait` and add this line to `.env`.

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/forma?replicaSet=rs0&directConnection=true
```

This database is unauthenticated and bound to loopback. Keep it private. Run `docker compose down` to stop it while retaining the volume.

For a manager account, set `ADMIN_EMAIL` to an unused email and `ADMIN_PASSWORD` to a strong unique password before startup. The server creates the account once. Existing accounts keep their original roles. Remove the bootstrap values after creation.

### Stripe Checkout

Set `STRIPE_SECRET_KEY` in `.env` to a sandbox key beginning with `sk_test_`. Install and sign into Stripe CLI once.

```sh
npm install -g @stripe/cli
stripe login
```

Run `npm run local`. The launcher reads the signing secret directly from the listener and checks pending orders against Stripe at startup. Use a [Stripe test card](https://docs.stripe.com/testing) and fictional shipping details. Only standalone `npm start` needs a separately managed webhook and `STRIPE_WEBHOOK_SECRET`.

The API verifies signed events using the raw request body. It checks the amount, currency, order reference and payment status before confirming an order. A pending checkout can be resumed from **My orders**. Session expiration releases reserved inventory. See [Stripe webhook signatures](https://docs.stripe.com/webhooks/signature).

## Recommendations

`ml/train.py` builds TF-IDF vectors from product tags, matching name terms, category and colour. It stores the pairwise cosine similarities in `shared/similarity.json`. The model is included in the repository, so Python is only needed to retrain it or run model tests.

`shared/rank.js` scores each available product using purchases (5), bag entries (4), saves (3) and recent views (1.6 for the latest view, decreasing by 20% per earlier view). It ranks fresh options ahead of products already purchased, saved, bagged or viewed most recently. New shoppers start with catalogue order.

After editing the catalogue features, run the following with Python 3.10 or newer.

```sh
python ml/train.py
python ml/test_train.py
npm run build
```

## Tests

```sh
npm test
```

The suite covers authentication, account isolation, admin permissions, prices, stock contention, duplicate orders, signed Stripe events and recommendation ranking. It uses in-memory SQLite by default. Set `TEST_MONGO_URI` to an isolated test replica set for MongoDB tests. The suite creates randomly named databases there.

The payment tests stub Checkout session creation and use the Stripe SDK to verify signed event fixtures. No live charges are made.

## Source map

| Directory | Contents |
| --- | --- |
| `client/` | React storefront, account screens and admin dashboard |
| `server/` | Express API, scrypt password hashing, sessions and database adapters |
| `shared/` | Catalogue, ranking model, inventory rules and order transitions |
| `ml/` | Python model fitting and model checks |
| `scripts/` | Local startup and client build |
| `tests/` | Integration and ranking tests |
| `public/` | Product images and store icon |
| `docs/` | Font licences |

Products and prices are fictional. This application does not provide live payments, refunds, shipping, tax calculation or transactional email.

