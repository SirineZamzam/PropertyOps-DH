# PropertyOps Deployment and Operations

## Production Topology

```text
Frontend        Vercel
Backend         Render (Docker)
Database        Neon PostgreSQL
Payments        Stripe test mode
AI              Gemini
Document storage Backblaze B2 (private S3-compatible bucket)
Source control  GitHub
CI              GitHub Actions
```

Production branch:

```text
main
```

## Production URLs

```text
Frontend:
https://propertyops-sz.vercel.app

Backend:
https://propertyops-api-1du2.onrender.com

Health:
https://propertyops-api-1du2.onrender.com/health

Swagger:
https://propertyops-api-1du2.onrender.com/docs

Stripe webhook:
https://propertyops-api-1du2.onrender.com/api/stripe/webhook
```

## Render Backend

Deploy the backend as a Docker service.

Render settings:

```text
Runtime: Docker
Root Directory: backend
Dockerfile Path: ./Dockerfile
```

Do not configure separate build or start commands. The Dockerfile:

- Installs Python dependencies.
- Installs Tesseract OCR.
- Runs as a non-root application user.
- Runs `alembic upgrade head` before starting Uvicorn.
- Listens on the Render-provided `PORT`.

GitHub Actions also builds the backend Docker image during CI.

## Render Environment

Configure these variables in the Render service environment:

```env
DATABASE_URL=postgresql+psycopg://...
TEST_DATABASE_URL=

FRONTEND_ORIGIN=https://propertyops-sz.vercel.app
FRONTEND_URL=https://propertyops-sz.vercel.app

JWT_SECRET_KEY=secure-random-production-secret
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60

STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_CURRENCY=usd

GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.5-flash-lite
AI_MAX_RECORDS_PER_TYPE=30
AI_REQUESTS_PER_HOUR=5
AI_LOOKBACK_DAYS=365
AI_TIMEOUT_SECONDS=30
```

Do not add a trailing slash to `FRONTEND_ORIGIN` or `FRONTEND_URL`.

## Document Storage

Production document uploads must use the private Backblaze B2 bucket. Render's application filesystem is not persistent storage.

Configure these additional Render environment variables:

```env
DOCUMENT_STORAGE_BACKEND=s3
DOCUMENT_STORAGE_DIR=storage/documents
MAX_DOCUMENT_SIZE_MB=10

B2_ENDPOINT_URL=https://s3.eu-central-003.backblazeb2.com
B2_BUCKET_NAME=propertyops-documents
B2_KEY_ID=...
B2_APPLICATION_KEY=...
```

Use the actual B2 application key credentials from your private credential storage. Never commit them or put real credentials in this document.

The B2 application key must have access to the `propertyops-documents` bucket.

The Docker image includes Tesseract OCR and configures:

```text
TESSERACT_CMD=/usr/bin/tesseract
```

## Vercel Frontend

Monorepo commands:

```text
Install Command:
npm --prefix frontend ci

Build Command:
npm --prefix frontend run build

Output Directory:
frontend/dist
```

Production environment variable:

```env
VITE_API_URL=https://propertyops-api-1du2.onrender.com/api
```

The root `vercel.json` handles SPA rewrites.

## Stripe Production-Test Webhook

Endpoint:

```text
https://propertyops-api-1du2.onrender.com/api/stripe/webhook
```

Keep the rent-related events:

```text
checkout.session.completed
checkout.session.expired
payment_intent.payment_failed
```

Add subscription events:

```text
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
invoice.paid
invoice.payment_failed
```

The signing secret for this exact endpoint must be stored in Render as:

```text
STRIPE_WEBHOOK_SECRET
```

Do not use a Stripe CLI `whsec_...` value in production.

The shared webhook distinguishes flows with:

```text
flow=RENT
flow=SUBSCRIPTION
```

## Production Admin Provisioning

Public registration cannot create an admin.

After production migrations finish, create the one admin from the Render service shell:

```bash
python -m scripts.create_admin \
  --email "admin@propertyops.dev" \
  --password "<PRIVATE_PRODUCTION_ADMIN_PASSWORD>" \
  --first-name "PropertyOps" \
  --last-name "Admin"
```

Use a private password that is not stored in the repository.

## Final Local Release Checks

Backend:

```powershell
cd backend

python -m compileall app
alembic heads
alembic current
python -m pytest tests -q
```

Frontend:

```powershell
cd ..\frontend

npm run lint
npm run build
```

Repository:

```powershell
cd ..
git diff --check
git status
```

## Release Procedure

### 1. Feature branch

Complete implementation, regression checks, and documentation on:

```text
feature/document-ai
```

Review the complete diff before committing.

### 2. Development

Open a pull request from `feature/document-ai` into `development`.

Wait for GitHub Actions to pass, including:

- Backend syntax check and migrations.
- Backend tests.
- Frontend lint and build.
- Backend Docker image build.

Merge only after review and successful CI.

### 3. Main

Open a pull request from `development` into `main`.

Wait for GitHub Actions to pass again. Merge only after review and successful CI.

### 4. Render / Neon

Render deploys from `main`.

Watch the deployment logs and confirm Alembic migrations complete before Uvicorn starts.

Health must return:

```json
{"status":"ok"}
```

Confirm the Render environment contains the production database, Gemini, and Backblaze B2 settings.

### 5. Vercel

Confirm production deployment uses `main`.

Verify the frontend in an incognito/private browser.

### 6. Stripe

Confirm the test-mode webhook has all rent and subscription events enabled and recent deliveries return successful responses.

### 7. Admin

Provision the production admin if one does not already exist.

### 8. Smoke tests

Run the checklist below.

## Production Smoke Tests

### Infrastructure

- Render service is Live.
- `/health` returns `ok`.
- `/docs` opens.
- Production migrations completed.
- Vercel deployment is Ready.
- Frontend is public.
- Nested route refresh works.
- Render can access the private B2 bucket.

### Authentication / Authorization

- Owner can register.
- Owner sees plan-choice screen.
- Owner can login.
- Tenant can login.
- Admin can login.
- Logged-out protected routes are blocked.
- Tenant cannot enter owner/admin resources.
- Owner cannot enter admin resources.
- Admin cannot enter owner-only routes.

### Owner

- Overview loads.
- Properties/buildings/units load.
- People/leases load.
- Tenant management loads.
- Lease creation generates obligations.
- Maintenance loads.
- Property expenses work.
- General expenses work.
- Financial overview updates.
- Rent page loads.
- Manual cash payment works.
- PDF receipt works.
- Subscription page loads.
- Plan/usage badge loads.

### Document Intelligence

- Owner can upload a valid PDF invoice.
- Owner can upload a valid JPEG or PNG invoice.
- Unsupported file types and invalid file signatures are rejected.
- Oversized files are rejected.
- Duplicate uploads for the same owner and property are rejected.
- Uploaded files persist in the private B2 bucket.
- Document processing reaches `REVIEW_REQUIRED` or a clearly reported `FAILED` state.
- Extracted invoice fields and line items can be reviewed and edited.
- Missing or invalid required fields prevent approval.
- No expenses are created before approval.
- Approval creates the expected linked expenses.
- Repeated approval does not create duplicate expenses.
- Rejected documents do not create expenses.
- One owner cannot view, download, edit, approve, or delete another owner's documents.
- Approved documents cannot be deleted.

### Tenant

- Active home/lease loads.
- Owner contact displays.
- Only unpaid obligations are shown.
- Rent Checkout opens.
- Verified paid rent appears in history.
- PDF receipt downloads.
- Maintenance creation/tracking works.

### Admin

- Overview loads.
- Owners table loads.
- Plan/status/usage columns load.
- Owner deactivate/reactivate works.
- Plans page loads.
- Subscriptions page loads.
- Subscription-payment page loads.

## Rent Stripe Production Test

1. Use an owner with a tenant and pending obligation.
2. Sign in as the tenant.
3. Start Checkout.
4. Use test card:

```text
4242 4242 4242 4242
```

Use any future expiry and valid test CVC.

5. Complete Checkout.
6. Confirm Stripe delivery succeeds.
7. Confirm payment becomes `PAID`.
8. Confirm obligation becomes `PAID`.
9. Confirm it disappears from unpaid rent.
10. Confirm payment history keeps it.
11. Download the PDF receipt.
12. Confirm owner recent payment activity shows it.

## Subscription Stripe Production Test

Use a fresh owner.

1. Register.
2. Confirm plan selection appears.
3. Choose Standard monthly.
4. Complete Stripe test Checkout.
5. Confirm subscription webhook deliveries succeed.
6. Confirm status becomes `ACTIVE`.
7. Confirm sidebar shows Standard.
8. Confirm Standard property allowance is active.
9. Confirm owner subscription-payment history shows a `PAID` invoice.
10. Confirm Admin > Subscriptions shows `ACTIVE`.
11. Confirm Admin > Subscription payments shows the invoice.
12. Optionally schedule cancellation, then immediately click **Keep subscription** to verify the period-end cancellation toggle without ending the demo subscription.

## Gemini Production Test

1. Use an owner with maintenance/expense history.
2. Request one property or unit analysis.
3. Confirm job reaches `COMPLETED`.
4. Confirm insight persists.
5. Confirm evidence references valid supplied records.

Live evals remain optional:

```powershell
python -m evals.run_ai_evals
```

## Responsive UX

Verify at least:

```text
~390px mobile
~768px tablet
desktop
```

Check sidebar/mobile menu, modals, horizontally scrollable tables, subscription cards, rent/payment screens, and dark mode.

## Troubleshooting

### Render migration failure

Read the exact Alembic/PostgreSQL error before changing production data. Do not manually delete schema objects or stamp revisions blindly.

### Document upload or processing failure

Check Render logs, B2 endpoint and credentials, bucket permissions, document storage configuration, Tesseract availability, and Gemini key/model/quota.

### Rent remains PROCESSING

Check the test-mode Stripe key, webhook URL, endpoint signing secret, `checkout.session.completed`, Stripe delivery result, and Render logs.

### Subscription remains INCOMPLETE

Check:

```text
customer.subscription.created
customer.subscription.updated
invoice.paid
```

Also inspect Stripe delivery responses, Render logs, and metadata (`flow`, `owner_id`, `plan_id`, `billing_interval`).

### CORS/API errors

Verify:

```text
VITE_API_URL
FRONTEND_ORIGIN
FRONTEND_URL
```

### AI job fails

Check Gemini key/model/quota, timeout settings, operational history, and Render logs.

## Rollback

For an application regression:

1. Identify the last known-good commit.
2. Revert or redeploy application code.
3. Do not blindly downgrade destructive database migrations.
4. Verify schema compatibility.
5. Prefer a forward-fix migration when schema repair is required.
6. Rerun production smoke tests.

## Secret Handling

Never commit database credentials, JWT secrets, Stripe keys, webhook secrets, Gemini keys, B2 credentials, or real `.env` files.
