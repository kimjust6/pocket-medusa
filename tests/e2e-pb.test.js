const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function findPocketBaseBin() {
    const candidates = [
        process.env.POCKETBASE_BIN,
        "pocketbase",
        path.join(os.homedir(), ".local", "bin", "pocketbase"),
    ].filter(Boolean);
    for (const bin of candidates) {
        try {
            execFileSync(bin, ["--version"], { stdio: "ignore" });
            return bin;
        } catch (_) {}
    }
    return null;
}

async function waitForHealth(baseUrl, timeoutMs = 12000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const res = await fetch(`${baseUrl}/api/health`);
            if (res.ok) return true;
        } catch (_) {}
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`PocketBase did not become healthy within ${timeoutMs}ms`);
}

describe("Live PocketBase E2E smoke test", () => {
    it("boots on a fresh pb_data dir, runs all migrations, and serves store & admin APIs", async (t) => {
        const pbBin = findPocketBaseBin();
        if (!pbBin) {
            t.skip("pocketbase binary not found in PATH");
            return;
        }

        const repoRoot = path.resolve(__dirname, "..");
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-e2e-"));
        const port = 18090 + Math.floor(Math.random() * 1000);
        const baseUrl = `http://127.0.0.1:${port}`;
        const adminEmail = "e2e-admin@pocketstore.example";
        const adminPassword = "e2e-password-123";

        const child = spawn(
            pbBin,
            [
                "serve",
                `--dir=${tempDir}`,
                `--hooksDir=${path.join(repoRoot, "pb_hooks")}`,
                `--migrationsDir=${path.join(repoRoot, "pb_migrations")}`,
                `--publicDir=${path.join(repoRoot, "pb_public")}`,
                `--http=127.0.0.1:${port}`,
            ],
            {
                cwd: repoRoot,
                env: {
                    ...process.env,
                    ADMIN_EMAIL: adminEmail,
                    ADMIN_PASSWORD: adminPassword,
                    ADMIN_SESSION_SECRET: "e2e_test_secret_key",
                },
                stdio: ["ignore", "pipe", "pipe"],
            }
        );

        let stderr = "";
        child.stderr.on("data", (chunk) => { stderr += String(chunk); });

        try {
            await waitForHealth(baseUrl);

            // 1. Storefront products
            const prodRes = await fetch(`${baseUrl}/api/store/products`);
            assert.equal(prodRes.status, 200, `Expected 200 from /api/store/products, stderr: ${stderr}`);
            const prodData = await prodRes.json();
            assert.ok(Array.isArray(prodData.products) && prodData.products.length > 0);

            // 2. Cart + Checkout
            const cartRes = await fetch(`${baseUrl}/api/store/cart`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "add", variant_id: prodData.products[0].variants[0].id, quantity: 1 }),
            });
            assert.equal(cartRes.status, 200);
            const cartData = await cartRes.json();
            assert.ok(cartData.cart?.id);
            const cartCookie = (cartRes.headers.get("set-cookie") || "").split(";")[0];

            const addrRes = await fetch(`${baseUrl}/api/store/checkout`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Cookie: cartCookie },
                body: JSON.stringify({
                    action: "addresses",
                    email: "e2e-shopper@pocketstore.example",
                    shipping_address: {
                        first_name: "E2E",
                        last_name: "Shopper",
                        address_1: "100 Test Way",
                        city: "Austin",
                        postal_code: "78701",
                        country_code: "us",
                    },
                }),
            });
            assert.equal(addrRes.status, 200);

            const compRes = await fetch(`${baseUrl}/api/store/checkout`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Cookie: cartCookie },
                body: JSON.stringify({ action: "complete", idempotency_key: `e2e_idem_${Date.now()}` }),
            });
            assert.equal(compRes.status, 200);
            const compData = await compRes.json();
            assert.ok(compData.order?.id);

            // 3. Customer auth + forgot/reset password
            const custEmail = `e2e_cust_${Date.now()}@pocketstore.example`;
            const regRes = await fetch(`${baseUrl}/api/store/account`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "register", email: custEmail, password: "password123", first_name: "E2E" }),
            });
            assert.equal(regRes.status, 200);

            const forgotRes = await fetch(`${baseUrl}/api/store/account`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "forgot_password", email: custEmail }),
            });
            assert.equal(forgotRes.status, 200);
            const forgotData = await forgotRes.json();
            assert.equal(forgotData.ok, true);
            assert.ok(forgotData.reset_token);

            const resetRes = await fetch(`${baseUrl}/api/store/account`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "reset_password", token: forgotData.reset_token, password: "newpassword456" }),
            });
            assert.equal(resetRes.status, 200);

            // 4. Admin auth + overview + audit logs
            const adminAuthRes = await fetch(`${baseUrl}/api/admin/auth`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "login", email: adminEmail, password: adminPassword }),
            });
            assert.equal(adminAuthRes.status, 200);
            const adminCookie = (adminAuthRes.headers.get("set-cookie") || "").split(";")[0];
            assert.ok(adminCookie.includes("pm_admin_token"));

            const ovRes = await fetch(`${baseUrl}/api/admin/overview`, { headers: { Cookie: adminCookie } });
            assert.equal(ovRes.status, 200);
            const ovData = await ovRes.json();
            assert.ok(ovData.metrics);

            const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, { headers: { Cookie: adminCookie } });
            assert.equal(auditRes.status, 200);
            const auditData = await auditRes.json();
            assert.ok(Array.isArray(auditData.audit_logs));
        } finally {
            child.kill("SIGTERM");
            await new Promise((r) => setTimeout(r, 300));
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
    });
});
