#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function maskSecret(value) {
  if (!value) return '(empty)';
  if (value.length <= 8) return '****';
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

function isUuid(value) {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

async function fetchJson(url, token) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return {
    ok: res.ok,
    status: res.status,
    retryAfter: res.headers.get('x-sepay-userapi-retry-after'),
    data: json,
  };
}

async function main() {
  loadEnvFile(path.resolve(process.cwd(), '.env'));
  loadEnvFile(path.resolve(process.cwd(), '../.env'));

  const mode = (process.env.SEPAY_PAYMENT_MODE || 'static_qr').trim().toLowerCase();
  const baseUrl = (
    process.env.SEPAY_BASE_URL || 'https://userapi-sandbox.sepay.vn/v2'
  ).replace(/\/$/, '');
  const apiToken = (process.env.SEPAY_API_TOKEN || '').trim();
  const bankAccountId = (
    process.env.SEPAY_BANK_ACCOUNT_ID ||
    process.env.SEPAY_BANK_ACCOUNT_XID ||
    ''
  ).trim();
  const bankCode = (process.env.SEPAY_BANK_CODE || '').trim();
  const bankName = (process.env.SEPAY_BANK_NAME || '').trim();
  const accountNumber = (process.env.SEPAY_ACCOUNT_NUMBER || '').trim();
  const accountName = (process.env.SEPAY_ACCOUNT_NAME || '').trim();
  const terminalId = (process.env.SEPAY_TERMINAL_ID || '').trim();
  const vaPrefix = (process.env.SEPAY_VA_PREFIX || '').trim();
  const webhookSecret = (process.env.SEPAY_WEBHOOK_SECRET || '').trim();

  let errors = 0;
  let warnings = 0;

  const ok = (msg) => console.log(`  [OK]   ${msg}`);
  const warn = (msg) => {
    warnings += 1;
    console.log(`  [WARN] ${msg}`);
  };
  const fail = (msg) => {
    errors += 1;
    console.log(`  [ERR]  ${msg}`);
  };

  console.log('FinGuard SePay Sandbox Doctor');
  console.log('=============================');
  console.log(`Mode: ${mode} | Base URL: ${baseUrl}\n`);

  if (mode !== 'static_qr' && mode !== 'order_va') {
    fail(`SEPAY_PAYMENT_MODE="${mode}" is invalid (expected "static_qr" or "order_va")`);
  } else {
    ok(`SEPAY_PAYMENT_MODE=${mode}`);
  }

  if (!webhookSecret) {
    warn('SEPAY_WEBHOOK_SECRET is empty — live POST /webhooks/sepay requests will fail auth');
  } else {
    ok(`SEPAY_WEBHOOK_SECRET=${maskSecret(webhookSecret)}`);
  }

  if (mode === 'static_qr') {
    if (!bankCode) fail('SEPAY_BANK_CODE is required for static_qr mode (e.g. MB, ACB)');
    else ok(`SEPAY_BANK_CODE=${bankCode}`);

    if (!accountNumber) fail('SEPAY_ACCOUNT_NUMBER is required for static_qr mode');
    else ok(`SEPAY_ACCOUNT_NUMBER=${accountNumber}`);

    if (!bankName) warn('SEPAY_BANK_NAME is empty');
    if (!accountName) warn('SEPAY_ACCOUNT_NAME is empty');
  }

  if (mode === 'order_va') {
    if (!apiToken) {
      fail('SEPAY_API_TOKEN is required for order_va mode');
    } else {
      ok(`SEPAY_API_TOKEN=${maskSecret(apiToken)}`);
    }

    if (!bankAccountId) {
      fail('SEPAY_BANK_ACCOUNT_ID is required for order_va mode');
    } else if (!isUuid(bankAccountId)) {
      fail(`SEPAY_BANK_ACCOUNT_ID="${bankAccountId}" must be a UUID from GET /v2/bank-accounts`);
    } else {
      ok(`SEPAY_BANK_ACCOUNT_ID=${bankAccountId}`);
    }

    const upperBank = `${bankCode} ${bankName}`.toUpperCase();
    if (upperBank.includes('VCB') || upperBank.includes('VIETCOMBANK')) {
      if (!terminalId) {
        fail('SEPAY_TERMINAL_ID is required for Vietcombank Order VA');
      } else if (isUuid(terminalId)) {
        fail(
          `SEPAY_TERMINAL_ID="${terminalId}" looks like a UUID; Vietcombank requires the raw Terminal ID (e.g. from /terminals)`,
        );
      } else {
        ok(`SEPAY_TERMINAL_ID=${terminalId}`);
      }
    } else if (upperBank.includes('STB') || upperBank.includes('SACOMBANK')) {
      if (!vaPrefix) {
        fail('SEPAY_VA_PREFIX is required for Sacombank Order VA');
      } else {
        ok(`SEPAY_VA_PREFIX=${vaPrefix}`);
      }
    }

    if (apiToken) {
      console.log('\nChecking SePay API v2...');
      try {
        const accountsRes = await fetchJson(`${baseUrl}/bank-accounts`, apiToken);
        if (!accountsRes.ok) {
          fail(`GET ${baseUrl}/bank-accounts returned HTTP ${accountsRes.status}`);
        } else {
          const accounts = Array.isArray(accountsRes.data?.data)
            ? accountsRes.data.data
            : Array.isArray(accountsRes.data)
              ? accountsRes.data
              : [];
          ok(`GET /bank-accounts succeeded (${accounts.length} account(s) found)`);

          const matched = accounts.find((acc) => acc.id === bankAccountId);
          if (bankAccountId && !matched) {
            fail(
              `SEPAY_BANK_ACCOUNT_ID=${bankAccountId} not found in /bank-accounts. Available IDs: ${
                accounts.map((a) => `${a.id} (${a.bank_code || a.bank_short_name || '?'})`).join(', ') || 'none'
              }`,
            );
          } else if (matched) {
            const accType = matched.account_type || 'unknown';
            ok(
              `Matched bank account: ${matched.account_number || '?'} (${matched.bank_short_name || matched.bank_code || '?'}, type=${accType})`,
            );
            if (
              (upperBank.includes('VCB') || upperBank.includes('VIETCOMBANK')) &&
              accType === 'personal'
            ) {
              warn(
                'Vietcombank account_type is "personal"; Order VA typically requires "enterprise" or "household"',
              );
            }
          }
        }

        if (bankAccountId && (upperBank.includes('VCB') || upperBank.includes('VIETCOMBANK'))) {
          const termRes = await fetchJson(`${baseUrl}/bank-accounts/${bankAccountId}/terminals`, apiToken);
          if (termRes.ok) {
            const terminals = Array.isArray(termRes.data?.data)
              ? termRes.data.data
              : Array.isArray(termRes.data)
                ? termRes.data
                : [];
            ok(`GET /bank-accounts/${bankAccountId}/terminals succeeded (${terminals.length} terminal(s) found)`);
          } else {
            warn(`GET /bank-accounts/${bankAccountId}/terminals returned HTTP ${termRes.status}`);
          }
        } else if (bankAccountId && (upperBank.includes('STB') || upperBank.includes('SACOMBANK'))) {
          const prefixRes = await fetchJson(`${baseUrl}/bank-accounts/${bankAccountId}/prefixes`, apiToken);
          if (prefixRes.ok) {
            ok(`GET /bank-accounts/${bankAccountId}/prefixes succeeded`);
          } else {
            warn(`GET /bank-accounts/${bankAccountId}/prefixes returned HTTP ${prefixRes.status}`);
          }
        }

        const txRes = await fetchJson(`${baseUrl}/transactions?limit=1`, apiToken);
        if (txRes.ok) {
          ok('GET /transactions?limit=1 succeeded (transaction-read scope verified)');
        } else {
          warn(`GET /transactions?limit=1 returned HTTP ${txRes.status}`);
        }

        const whRes = await fetchJson(`${baseUrl}/webhooks`, apiToken);
        if (whRes.ok) {
          const webhooks = Array.isArray(whRes.data?.data)
            ? whRes.data.data
            : Array.isArray(whRes.data)
              ? whRes.data
              : [];
          ok(`GET /webhooks succeeded (${webhooks.length} webhook(s) configured)`);
          for (const wh of webhooks) {
            console.log(`         - [${wh.active ? 'active' : 'inactive'}] ${wh.webhook_url || wh.url || '?'}`);
          }
        } else {
          warn(`GET /webhooks returned HTTP ${whRes.status} (check token permissions or SePay dashboard)`);
        }
      } catch (err) {
        fail(`Network error reaching ${baseUrl}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  const pgReady = Boolean(
    (process.env.SEPAY_PG_MERCHANT_ID || '').trim() &&
      (process.env.SEPAY_PG_SECRET_KEY || '').trim(),
  );
  const hubReady = Boolean(
    (process.env.SEPAY_BANKHUB_CLIENT_ID || '').trim() &&
      (process.env.SEPAY_BANKHUB_CLIENT_SECRET || '').trim(),
  );
  const einvoiceReady = Boolean(
    (process.env.SEPAY_EINVOICE_CLIENT_ID || '').trim() &&
      (process.env.SEPAY_EINVOICE_CLIENT_SECRET || '').trim(),
  );

  console.log('\nGate G0 Capability Matrix (Non-Banking Families):');
  console.log(`  - PAYMENT_GATEWAY : ${pgReady ? 'CONFIGURED (awaiting smoke)' : 'UNVERIFIED (missing SEPAY_PG_*)'}`);
  console.log(`  - BANK_HUB        : ${hubReady ? 'CONFIGURED (awaiting smoke)' : 'UNVERIFIED (missing SEPAY_BANKHUB_*)'}`);
  console.log(`  - EINVOICE        : ${einvoiceReady ? 'CONFIGURED (awaiting smoke)' : 'UNVERIFIED (missing SEPAY_EINVOICE_*)'}`);
  console.log('  - GENERAL_PAYOUT  : BLOCKED (no verified public chi ho sandbox contract)');
  console.log('  - OAUTH2 / SPEAKER: BLOCKED (requires app/hardware partner approval)');

  console.log(`\nSummary: ${errors} error(s), ${warnings} warning(s).`);
  process.exit(errors > 0 ? 1 : 0);
}

void main();
