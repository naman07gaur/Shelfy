# Deploying Shelfy on AWS (EC2 + RDS + S3 + SES)

One EC2 server runs the whole app in Docker; the database is Amazon RDS (managed PostgreSQL);
photos go to a private S3 bucket; email goes through Amazon SES. Everything in **ap-south-1
(Mumbai)**.

```
                     ┌──────────────── EC2 (t4g.medium, Ubuntu 24.04, Docker) ───────────────┐
Internet ──80/443──▶ │ nginx + certbot (host) ──▶ app (Next.js 127.0.0.1:3000) ◀── cron     │
                     └──────────────────────────────────────────┬────────────────────────────┘
                                                                │  (instance role, no keys)
                            RDS PostgreSQL 16 ◀── 5432 ─────────┼──▶ S3 bucket (photos, private)
                            (private, backups on)               └──▶ SES SMTP (email)
```

Files involved: `Dockerfile`, `docker-compose.prod.yml`, `docker/nginx/shelfy.conf`, `docker/cron.mjs`,
`.env.production.example`, `scripts/server-setup.sh`, `scripts/deploy.sh`, `scripts/prod.sh`,
`scripts/rollback.sh`.

Rough monthly cost: EC2 t4g.medium ≈ $25, RDS db.t4g.micro + 20 GB ≈ $15, Elastic IP ≈ $4,
S3/SES a few dollars at launch. Check the AWS pricing pages; new accounts get free-tier credits.

---

## Phase 1: AWS account basics (once)

1. **Turn on MFA for the root user**, then create an IAM user (or IAM Identity Center user)
   with admin rights for yourself and stop using root.
2. Pick region **Asia Pacific (Mumbai) ap-south-1** (top-right) and keep it for everything below.
3. **Billing → Budgets**: create a monthly budget (e.g. $50) with an email alert.

## Phase 2: Security groups (EC2 → Security Groups)

Use the default VPC.

| Name | Inbound rules |
|---|---|
| `shelfy-app-sg` | 22/tcp from **My IP** only · 80/tcp from 0.0.0.0/0 and ::/0 · 443/tcp from 0.0.0.0/0 and ::/0 |
| `shelfy-db-sg` | 5432/tcp from **source = `shelfy-app-sg`** (the security group, not an IP) |

Nothing else can reach the database.

## Phase 3: Database (RDS → Create database)

- Engine **PostgreSQL 16, 17 or 18** (all tested), template **Production** or **Free tier** (Dev/Test if cost matters).
- Deployment: Single-AZ to start (Multi-AZ doubles the cost; switch later if needed).
- Identifier `shelfy-db`, master username `shelfy`, a strong password (save it in a password manager).
- Instance `db.t4g.micro` (or `db.t4g.small` for more headroom). Storage gp3, 20 GB, autoscaling on (max 100 GB).
- Connectivity: default VPC, **Public access: No**, security group **`shelfy-db-sg`** (remove "default").
- Additional configuration: **Initial database name `shelfy`** (otherwise no database is created),
  **automated backups on, retention 7–14 days**, encryption on, deletion protection **on**.
- Create, wait until "Available", copy the **endpoint** (`shelfy-db.xxxx.ap-south-1.rds.amazonaws.com`).

The migrations enable `pg_trgm` and `unaccent` themselves; RDS allows both.
Connection string (note `sslmode=verify-full`; the Docker image includes the RDS CA bundle):

```
postgresql://shelfy:<password>@<endpoint>:5432/shelfy?sslmode=verify-full
```

URL-encode special characters in the password (`@` → `%40`, `/` → `%2F`, `#` → `%23`, …),
or use a password of letters and digits only.

## Phase 4: Photo bucket (S3 → Create bucket)

- Name e.g. `shelfy-photos-prod-<something-unique>`, region ap-south-1.
- **Block all public access: on** (default). Photos are served by the app through `/media/*`.
- Versioning optional; default encryption (SSE-S3) on.

## Phase 5: IAM role for the server (IAM → Roles → Create role)

- Trusted entity: **AWS service → EC2**. Name `shelfy-app-role`.
- Add an inline policy (replace the bucket name):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::shelfy-photos-prod-XXXX/*"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": "arn:aws:s3:::shelfy-photos-prod-XXXX"
    }
  ]
}
```

With this role attached to the server, `.env.production` needs **no S3 keys**.

## Phase 6: Email (SES)

1. **SES → Identities → Create identity → Domain** (your domain). Add the 3 DKIM CNAME records it
   shows to your DNS. Also add the custom MAIL FROM domain if you like (better deliverability).
2. Add a DMARC record at your DNS: `_dmarc.yourdomain.in  TXT  "v=DMARC1; p=none; rua=mailto:you@yourdomain.in"`.
3. **Request production access** (SES → Account dashboard). Until approved, SES only sends to
   addresses you've verified, so real users wouldn't get sign-up emails. Describe it honestly:
   transactional email only (verification, password reset), users opt in by signing up,
   bounces/complaints handled. Approval usually takes about a day.
4. **SMTP settings → Create SMTP credentials**. Save the SMTP username and password: these are
   not your AWS access keys.

## Phase 7: The server (EC2 → Launch instance)

- Name `shelfy-app`. AMI **Ubuntu Server 24.04 LTS, 64-bit (Arm)**.
- Type **t4g.medium** (2 vCPU, 4 GB). A 2 GB `t4g.small` works for running but builds are slow
  and need the swap the setup script adds.
- Key pair: create one, download the `.pem`, `chmod 400` it.
- Network: default VPC, auto-assign public IP on, security group **`shelfy-app-sg`**.
- Storage: **30 GB gp3** (Docker images and build cache).
- Advanced details:
  - IAM instance profile: **`shelfy-app-role`**
  - Metadata version: **V2 only**, **Metadata response hop limit: 2** (containers need the
    extra hop to read the instance role; with 1, photo uploads fail with credential errors)
- Launch. Then **Elastic IPs → Allocate → Associate** it with the instance, so the address
  survives restarts.

DNS at your registrar (or Route 53): `A  yourdomain.in → <Elastic IP>`. Optional `www`: add a second A record and `-d www.yourdomain.in` to the certbot command.

## Phase 8: Install and first deploy

```bash
ssh -i shelfy.pem ubuntu@<Elastic IP>

# 1. Docker, nginx, certbot, swap, automatic security updates
curl -fsSL https://raw.githubusercontent.com/naman07gaur/Shelfy/main/scripts/server-setup.sh -o setup.sh
bash setup.sh
exit          # log out and back in so the docker group applies
ssh -i shelfy.pem ubuntu@<Elastic IP>

# 2. Code (for a private repo, add a read-only deploy key: GitHub → repo → Settings → Deploy keys)
sudo mkdir -p /opt/shelfy && sudo chown ubuntu /opt/shelfy
git clone https://github.com/naman07gaur/Shelfy.git /opt/shelfy
cd /opt/shelfy

# 3. Settings
cp .env.production.example .env.production
openssl rand -base64 32     # → BETTER_AUTH_SECRET
openssl rand -hex 24        # → CRON_SECRET
nano .env.production        # fill in domain, DATABASE_URL, SES SMTP, S3 bucket, secrets
chmod 600 .env.production

# 4. Check the database is reachable (optional)
psql "$(grep ^DATABASE_URL .env.production | cut -d'"' -f2 | sed 's/verify-full/require/')" -c 'select version()'

# 5. Deploy: migrate → seed → build → start → health check (first build takes ~5–10 min)
#    The app then answers on 127.0.0.1:3000 (only on this server): curl -s localhost:3000/api/health
./scripts/deploy.sh

# 6. nginx in front + HTTPS certificate (certbot edits the nginx file and sets up auto-renewal)
sudo cp docker/nginx/shelfy.conf /etc/nginx/sites-available/shelfy
sudo sed -i 's/shelfy.example.in/yourdomain.in www.yourdomain.in/' /etc/nginx/sites-available/shelfy
sudo ln -sf /etc/nginx/sites-available/shelfy /etc/nginx/sites-enabled/shelfy
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d yourdomain.in -d www.yourdomain.in --redirect -m you@example.com --agree-tos
sudo certbot renew --dry-run      # confirms automatic renewal works

# 7. Open https://yourdomain.in, sign up with your own email, confirm it, then:
./scripts/prod.sh admin:grant you@yourdomain.in
```

DNS must already point to the server before step 6, or certbot can't get the certificate.

## Phase 9: Verify before announcing

- [ ] `https://yourdomain.in/api/health` → `{"ok":true}`; `http://` redirects to `https://`
- [ ] Sign up with a real address → email arrives (not spam) → link works
- [ ] Password reset email arrives
- [ ] List a book with a photo → photo shows (proves S3 + instance role)
- [ ] Second account requests it → notification → accept → chat → plan → both confirm → credits move
- [ ] `./scripts/prod.sh wallet:reconcile` → all wallets match
- [ ] `./scripts/prod.sh compose logs cron` shows the hourly jobs returning 200
- [ ] `/admin` works for you and is 404 for others
- [ ] https://securityheaders.com and https://www.ssllabs.com/ssltest/ give A/A+

## Phase 10: Monitoring and backups

- **Uptime**: UptimeRobot (free) or Route 53 health check on `https://yourdomain.in/api/health`, email alert.
- **CloudWatch alarms**: EC2 `StatusCheckFailed` (with *Recover instance* action), EC2 CPU > 80% for 15 min,
  RDS `FreeStorageSpace` < 2 GB, RDS CPU > 80%.
- **Money check daily** (on the server, `crontab -e`):
  ```
  0 3 * * * cd /opt/shelfy && ./scripts/prod.sh wallet:reconcile >> /var/log/shelfy-reconcile.log 2>&1
  ```
  (`sudo touch /var/log/shelfy-reconcile.log && sudo chown ubuntu /var/log/shelfy-reconcile.log` first.)
- **Backups**: RDS automated backups give point-in-time restore (RDS → Databases → Actions →
  Restore to point in time). **Try a restore once** into a new instance before launch, then delete it.
  Take a manual snapshot before risky releases. S3 photos: enable versioning if you want undo for deletes.
- **Logs**: `./scripts/prod.sh compose logs -f app` (JSON, secrets/emails redacted; rotated at 5 × 20 MB).
  To ship them to CloudWatch, switch the compose logging driver to `awslogs` and allow
  `logs:CreateLogStream`/`logs:PutLogEvents` in the instance role.

## Releasing updates

```bash
ssh ubuntu@<server> && cd /opt/shelfy && ./scripts/deploy.sh
```

It pulls `main`, applies new migrations, rebuilds and restarts. Expect a few seconds of downtime
at the restart. Each release is tagged with its git commit.

**Rollback**: `./scripts/rollback.sh <commit>` switches back to an earlier image
(`docker images shelfy-app` lists them). Migrations are not rolled back; Shelfy's migrations
only add things, so an older app runs on the newer schema. For a bad migration, restore RDS
to a point in time.

## Useful commands

| Task | Command |
|---|---|
| Status | `./scripts/prod.sh compose ps` |
| Logs | `./scripts/prod.sh compose logs -f app` (or `cron`); nginx: `/var/log/nginx/` |
| Reload nginx after editing its file | `sudo nginx -t && sudo systemctl reload nginx` |
| Certificate status | `sudo certbot certificates` |
| Restart app | `./scripts/prod.sh compose restart app` |
| Grant admin | `./scripts/prod.sh admin:grant someone@example.com` |
| Reconcile wallets | `./scripts/prod.sh wallet:reconcile` |
| SQL shell | `psql "<DATABASE_URL with sslmode=require>"` |
| Disk cleanup | `docker system prune -f` (keeps tagged images) |

## Things to know

- **Settings are read at build time too** (security headers, prerendered pages): after editing
  `.env.production`, run `./scripts/deploy.sh --no-pull`, not just a restart.
- **The build talks to the database**: it prerenders public pages (e.g. recent books) from RDS,
  so build on the server (as `deploy.sh` does), not in CI without database access. The settings
  are mounted only during the build and never stored in the image.
- **One app server.** Next.js keeps its page cache per server. To run two or more servers
  behind a load balancer you'd need a shared cache handler (Redis) and a fixed
  `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, and the client-IP logic in
  `src/server/infra/request.ts` must read the address the load balancer appends.
- **nginx must overwrite `X-Forwarded-For`** (`proxy_set_header X-Forwarded-For $remote_addr;`, as in
  `docker/nginx/shelfy.conf`). The app trusts the first entry for rate limits; the common
  `$proxy_add_x_forwarded_for` would let visitors fake their IP and bypass the limits.
- **Don't put CloudFront/ALB in front of nginx** without revisiting client IPs for the same reason.
- **Keep the app port private.** Compose publishes it on `127.0.0.1:3000` only, and the security
  group doesn't open 3000. (Docker-published ports bypass `ufw`, so don't rely on ufw for that.)
- `vercel.json` is unused on AWS (the `cron` container replaces it).
