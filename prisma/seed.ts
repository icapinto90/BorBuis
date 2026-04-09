/**
 * Demo seed for local development / smoke-testing.
 * Creates a demo Organisation with 90 days of transaction history,
 * cash flow snapshots, some invoices, bills, and alerts.
 *
 * Usage: npm run db:seed
 *
 * Sets DEMO_ORG_ID in .env.local automatically so the dashboard
 * picks it up without manual copy-paste.
 */
import { PrismaClient, Decimal } from "@prisma/client";
import fs from "fs";
import path from "path";

const db = new PrismaClient();

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d;
}

function daysFromNow(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(0, 0, 0, 0);
  return d;
}

function rand(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function main() {
  console.log("Seeding demo data…");

  // Upsert demo org
  const org = await db.organisation.upsert({
    where: { id: "demo-org-seed" },
    update: {},
    create: {
      id: "demo-org-seed",
      name: "Apex Plumbing & HVAC LLC",
      industry: "plumbing_hvac",
    },
  });

  console.log(`Org: ${org.name} (${org.id})`);

  // ── Transactions ─────────────────────────────────────────────────────────
  // 90 days of daily income/expense pairs to give the chart something to show
  const txData: {
    externalId: string;
    provider: string;
    type: string;
    amount: number;
    date: Date;
    category: string;
    customerVendor: string;
    description: string;
  }[] = [];

  const customers = [
    "Rivera Homes",
    "Sunset Commercial",
    "Garcia Construction",
    "Blue Ridge Apts",
    "Park Lane Office",
  ];
  const vendors = [
    "Home Depot",
    "Ferguson Supply",
    "Fleet Fuel",
    "Payroll Processor",
    "Insurance Co",
  ];
  const jobCategories = ["plumbing", "hvac", "repair", "install", "service"];
  const expenseCategories = ["materials", "fuel", "payroll", "insurance", "misc"];

  for (let i = 90; i >= 1; i--) {
    const date = daysAgo(i);
    const dateStr = date.toISOString().split("T")[0].replace(/-/g, "");

    // Revenue: 1-3 jobs per day, weekdays heavier
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    const jobCount = isWeekend ? rand(0, 1) : rand(1, 3);
    for (let j = 0; j < jobCount; j++) {
      txData.push({
        externalId: `demo-inc-${dateStr}-${j}`,
        provider: "quickbooks",
        type: "income",
        amount: rand(800, 4500),
        date,
        category: jobCategories[rand(0, jobCategories.length - 1)],
        customerVendor: customers[rand(0, customers.length - 1)],
        description: "Job completion payment",
      });
    }

    // Expenses: 1-2 per day
    const expCount = rand(1, 2);
    for (let e = 0; e < expCount; e++) {
      txData.push({
        externalId: `demo-exp-${dateStr}-${e}`,
        provider: "quickbooks",
        type: "expense",
        amount: rand(200, 2200),
        date,
        category: expenseCategories[rand(0, expenseCategories.length - 1)],
        customerVendor: vendors[rand(0, vendors.length - 1)],
        description: "Operating expense",
      });
    }
  }

  // Bulk upsert transactions
  for (const tx of txData) {
    await db.transaction.upsert({
      where: {
        organisationId_provider_externalId: {
          organisationId: org.id,
          provider: tx.provider,
          externalId: tx.externalId,
        },
      },
      update: {},
      create: {
        organisationId: org.id,
        externalId: tx.externalId,
        provider: tx.provider,
        type: tx.type,
        amount: new Decimal(tx.amount),
        currency: "USD",
        date: tx.date,
        category: tx.category,
        customerVendor: tx.customerVendor,
        description: tx.description,
      },
    });
  }
  console.log(`Created ${txData.length} transactions`);

  // ── Cash Flow Snapshots ────────────────────────────────────────────────
  // Aggregate from transactions
  let runningBalance = new Decimal(18500); // opening balance

  const byDate = new Map<string, { cashIn: Decimal; cashOut: Decimal }>();
  for (const tx of txData) {
    const key = tx.date.toISOString().split("T")[0];
    const existing = byDate.get(key) ?? { cashIn: new Decimal(0), cashOut: new Decimal(0) };
    if (tx.type === "income") {
      existing.cashIn = existing.cashIn.plus(tx.amount);
    } else {
      existing.cashOut = existing.cashOut.plus(tx.amount);
    }
    byDate.set(key, existing);
  }

  for (const [dateStr, { cashIn, cashOut }] of [...byDate.entries()].sort()) {
    const netCash = cashIn.minus(cashOut);
    runningBalance = runningBalance.plus(netCash);
    const date = new Date(dateStr + "T00:00:00.000Z");
    await db.cashFlowSnapshot.upsert({
      where: { organisationId_date: { organisationId: org.id, date } },
      update: { cashIn, cashOut, netCash, runningBalance },
      create: {
        organisationId: org.id,
        date,
        cashIn,
        cashOut,
        netCash,
        runningBalance,
      },
    });
  }
  console.log(`Built ${byDate.size} cash flow snapshots`);

  // ── Invoices ─────────────────────────────────────────────────────────────
  const invoiceData = [
    { customer: "Rivera Homes", amount: 3200, status: "sent", daysOverdue: 15 },
    { customer: "Sunset Commercial", amount: 8750, status: "partial", daysOverdue: 5 },
    { customer: "Garcia Construction", amount: 1400, status: "sent", daysOverdue: 32 },
    { customer: "Blue Ridge Apts", amount: 5600, status: "paid", daysOverdue: 0 },
    { customer: "Park Lane Office", amount: 2100, status: "sent", daysOverdue: 0, daysTilDue: 10 },
  ];

  for (let i = 0; i < invoiceData.length; i++) {
    const inv = invoiceData[i];
    const issueDate = daysAgo(inv.daysOverdue + 30);
    const dueDate = inv.daysOverdue > 0
      ? daysAgo(inv.daysOverdue)
      : daysFromNow((inv as { daysTilDue?: number }).daysTilDue ?? 14);

    await db.invoice.upsert({
      where: {
        organisationId_provider_externalId: {
          organisationId: org.id,
          provider: "quickbooks",
          externalId: `demo-inv-${i + 1}`,
        },
      },
      update: {},
      create: {
        organisationId: org.id,
        externalId: `demo-inv-${i + 1}`,
        provider: "quickbooks",
        customer: inv.customer,
        amount: new Decimal(inv.amount),
        amountPaid: inv.status === "paid"
          ? new Decimal(inv.amount)
          : inv.status === "partial"
          ? new Decimal(Math.floor(inv.amount * 0.4))
          : new Decimal(0),
        currency: "USD",
        issueDate,
        dueDate,
        status: inv.status,
      },
    });
  }
  console.log("Created invoices");

  // ── Bills ─────────────────────────────────────────────────────────────────
  const billData = [
    { vendor: "Ferguson Supply", amount: 4200, status: "open", daysTilDue: 3 },
    { vendor: "Payroll Processor", amount: 12500, status: "open", daysTilDue: 6 },
    { vendor: "Fleet Fuel", amount: 890, status: "open", daysTilDue: 14 },
    { vendor: "Insurance Co", amount: 2100, status: "paid", daysTilDue: -5 },
    { vendor: "Home Depot", amount: 1650, status: "open", daysTilDue: 2 },
  ];

  for (let i = 0; i < billData.length; i++) {
    const bill = billData[i];
    await db.bill.upsert({
      where: {
        organisationId_provider_externalId: {
          organisationId: org.id,
          provider: "quickbooks",
          externalId: `demo-bill-${i + 1}`,
        },
      },
      update: {},
      create: {
        organisationId: org.id,
        externalId: `demo-bill-${i + 1}`,
        provider: "quickbooks",
        vendor: bill.vendor,
        amount: new Decimal(bill.amount),
        amountPaid: bill.status === "paid" ? new Decimal(bill.amount) : new Decimal(0),
        currency: "USD",
        issueDate: daysAgo(20),
        dueDate: bill.daysTilDue >= 0 ? daysFromNow(bill.daysTilDue) : daysAgo(-bill.daysTilDue),
        status: bill.status,
      },
    });
  }
  console.log("Created bills");

  // ── Alerts ────────────────────────────────────────────────────────────────
  const alertData = [
    {
      type: "low_runway",
      severity: "warning",
      title: "Cash runway under 60 days",
      body: "At current burn rate, cash reserves cover approximately 47 days. Consider accelerating collections or delaying non-critical spend.",
    },
    {
      type: "overdue_invoice",
      severity: "warning",
      title: "3 invoices overdue",
      body: "$12,950 in invoices are past due. Rivera Homes (32 days), Garcia Construction (15 days), and Sunset Commercial (5 days) have outstanding balances.",
    },
    {
      type: "large_bill_due",
      severity: "critical",
      title: "Payroll due in 6 days",
      body: "$12,500 payroll run due in 6 days. Ensure sufficient cash balance before processing.",
    },
  ];

  // Clear existing alerts and recreate (they're ephemeral demo state)
  await db.alert.deleteMany({ where: { organisationId: org.id } });
  for (const alert of alertData) {
    await db.alert.create({
      data: {
        organisationId: org.id,
        type: alert.type,
        severity: alert.severity,
        title: alert.title,
        body: alert.body,
      },
    });
  }
  console.log("Created alerts");

  // ── Write DEMO_ORG_ID to .env.local ──────────────────────────────────────
  const envPath = path.join(process.cwd(), ".env.local");
  const envLine = `DEMO_ORG_ID=${org.id}\n`;

  if (fs.existsSync(envPath)) {
    let content = fs.readFileSync(envPath, "utf8");
    if (content.includes("DEMO_ORG_ID=")) {
      content = content.replace(/^DEMO_ORG_ID=.*/m, envLine.trim());
    } else {
      content += "\n" + envLine;
    }
    fs.writeFileSync(envPath, content);
  } else {
    fs.writeFileSync(envPath, envLine);
  }
  console.log(`\nDEMO_ORG_ID=${org.id} written to .env.local`);
  console.log("\nSeed complete. Run: npm run dev");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
