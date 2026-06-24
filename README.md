# Shoppyfy Backend

Express + MongoDB API for the Booking & Packing Hub. The frontend (separate
Next.js repo) talks to this service over HTTP.

## Endpoints

| Method | Path             | Purpose                                  |
| ------ | ---------------- | ---------------------------------------- |
| GET    | `/health`        | Liveness check                           |
| GET    | `/api/bookings`  | List bookings (newest first)             |
| POST   | `/api/bookings`  | Create a booking                         |
| POST   | `/api/packing`   | Log packing activity + update status     |
| POST   | `/api/users`     | Register or log in a packer              |

## Setup

```bash
npm install
cp .env.example .env   # then edit values
npm run dev            # node --watch server.js
```

Requires a running MongoDB. With Docker:

```bash
docker run -d --name shoppyfy-mongo -p 27017:27017 -v shoppyfy-mongo-data:/data/db mongo:7
```

Or set `MONGODB_URI` to a MongoDB Atlas connection string in `.env`.

## Configuration (`.env`)

| Var                     | Default                     | Notes                                |
| ----------------------- | --------------------------- | ------------------------------------ |
| `PORT`                  | `4000`                      | HTTP port                            |
| `FRONTEND_ORIGIN`       | `http://localhost:3000`     | Allowed CORS origin                  |
| `MONGODB_URI`           | `mongodb://localhost:27017` | Connection string                    |
| `MONGODB_DB`            | `booking_hub`               | Database name                        |
| `PACKER_SESSION_SECRET` | —                           | Secret for signing packer sessions   |
