# Calculator App

A web-based calculator with a clickable UI, session-based authentication, and server-side rendering via EJS. Built with Node.js and Express.

---

## Project Structure

```
calculator-app/
├── src/
│   ├── calculator.js      # Core arithmetic functions (add, subtract, multiply, divide)
│   ├── server.js          # Express server — routes, session auth, EJS rendering
│   └── views/
│       ├── index.ejs      # Calculator UI (protected)
│       └── login.ejs      # Login form
├── .dockerignore
├── .env.example           # Environment variable template
├── .gitignore
├── Dockerfile
├── package.json
└── README.md
```

---

## Environment Assumptions

Before running the application, ensure your environment meets the following:

- **Node.js** v18 or higher — [download](https://nodejs.org)
- **npm** v8 or higher (bundled with Node.js)
- **Docker** (optional) — only required for the containerised run option
- A modern web browser (Chrome, Firefox, Safari, Edge)
- Ports `3000` (default) available on your machine, or set a custom `PORT`

---

## Configuration

The app is configured via environment variables. Copy `.env.example` to `.env` and adjust as needed:

```bash
cp .env.example .env
```

| Variable         | Default              | Description                                      |
|------------------|----------------------|--------------------------------------------------|
| `PORT`           | `3000`               | Port the server listens on                       |
| `SESSION_SECRET` | `calc-dev-secret`    | Secret used to sign session cookies — **change this in production** |

> **Note:** Never commit your `.env` file. It is excluded by `.gitignore`.

---

## Running Locally

```bash
# 1. Install dependencies
npm install

# 2. (Optional) configure environment
cp .env.example .env

# 3. Start the server
npm start
```

Open **http://localhost:3000** in your browser.

To run with live-reload during development:

```bash
npm run dev
```

---

## Running in Docker

```bash
# 1. Build the image
docker build -t calculator-app .

# 2. Run the container
docker run -d \
  --name calculator \
  -p 3000:3000 \
  -e SESSION_SECRET=your-secret-here \
  calculator-app

# 3. Open in browser
# http://localhost:3000

# View logs
docker logs -f calculator

# Stop and remove
docker stop calculator && docker rm calculator
```

---

## Users

Log in with any of the following credentials:

| Username   | Password   |
|------------|------------|
| `admin`    | `admin`    |
| `freeuser` | `freeuser` |
| `paiduser` | `paiduser` |

---

## Authentication

Authentication is handled via **server-side sessions** (`express-session`). On login, a session cookie is set in the browser. On logout, the session is destroyed server-side and the browser is redirected to the login page. All calculator routes and API endpoints require an active session.

---

## API Reference

All API endpoints require an active session (cookie-based). They can be called from the browser UI or via `curl` with a session cookie.

| Method | Endpoint        | Description          |
|--------|-----------------|----------------------|
| `GET`  | `/`             | Calculator UI        |
| `GET`  | `/login`        | Login page           |
| `POST` | `/login`        | Submit credentials   |
| `GET`  | `/logout`       | Destroy session      |
| `GET`  | `/health`       | Health check         |
| `GET`  | `/api/add`      | Returns `a + b`      |
| `GET`  | `/api/subtract` | Returns `a - b`      |
| `GET`  | `/api/multiply` | Returns `a * b`      |
| `GET`  | `/api/divide`   | Returns `a / b`      |

**Query parameters:** `?a=<number>&b=<number>`

### curl Examples

To use the API via curl, first obtain a session cookie by logging in:

```bash
# Login and save session cookie
curl -c cookies.txt -X POST http://localhost:3000/login \
  -d "username=admin&password=admin"

# Addition — 12 + 8
curl -b cookies.txt "http://localhost:3000/api/add?a=12&b=8"
# {"operation":"add","a":12,"b":8,"result":20}

# Subtraction — 100 - 42
curl -b cookies.txt "http://localhost:3000/api/subtract?a=100&b=42"
# {"operation":"subtract","a":100,"b":42,"result":58}

# Multiplication — 6 × 7
curl -b cookies.txt "http://localhost:3000/api/multiply?a=6&b=7"
# {"operation":"multiply","a":6,"b":7,"result":42}

# Division — 99 ÷ 3
curl -b cookies.txt "http://localhost:3000/api/divide?a=99&b=3"
# {"operation":"divide","a":99,"b":3,"result":33}

# Division by zero (error case)
curl -b cookies.txt "http://localhost:3000/api/divide?a=10&b=0"
# {"error":"Division by zero is not allowed."}

# Logout
curl -b cookies.txt http://localhost:3000/logout
```

---

## Dependencies

| Package | Version | Purpose |
|---|---|---|
| [express](https://expressjs.com/) | `^5.2.1` | HTTP routing and middleware |
| [ejs](https://ejs.co/) | `^3.1.10` | Server-side HTML templating |
| [express-session](https://github.com/expressjs/session) | `^1.18.1` | Session-based authentication |
| [winston](https://github.com/winstonjs/winston) | `^3.11.0` | Structured console logging |

---

## License

MIT
