/**
 * POST /api/settings/alerts
 * Save alert threshold settings for the demo organisation.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

const bodySchema = z.object({
  runwayWarningDays: z.number().int().min(1).max(365),
  runwayCriticalDays: z.number().int().min(1).max(365),
  emailNotifications: z.boolean(),
  notificationEmail: z.string().email().optional().or(z.literal("")),
});

export async function POST(req: NextRequest) {
  const raw = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", issues: parsed.error.flatten() }, { status: 400 });
  }

  const { runwayWarningDays, runwayCriticalDays, emailNotifications, notificationEmail } = parsed.data;

  if (runwayCriticalDays >= runwayWarningDays) {
    return NextResponse.json(
      { error: "Critical threshold must be less than warning threshold" },
      { status: 400 }
    );
  }

  const settings = await db.alertSettings.upsert({
    where: { organisationId: DEMO_ORG_ID },
    update: {
      runwayWarningDays,
      runwayCriticalDays,
      emailNotifications,
      notificationEmail: notificationEmail || null,
    },
    create: {
      organisationId: DEMO_ORG_ID,
      runwayWarningDays,
      runwayCriticalDays,
      emailNotifications,
      notificationEmail: notificationEmail || null,
    },
  });

  return NextResponse.json({ ok: true, settings });
}

export async function GET() {
  const settings = await db.alertSettings.findUnique({
    where: { organisationId: DEMO_ORG_ID },
  });

  return NextResponse.json(
    settings ?? {
      runwayWarningDays: 60,
      runwayCriticalDays: 30,
      emailNotifications: false,
      notificationEmail: null,
    }
  );
}
