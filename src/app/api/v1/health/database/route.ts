
import { NextResponse } from "next/server";
import {
  connectToDatabase,
  isDatabaseConnected,
} from "@/modules/shared/database/connection";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectToDatabase();

    return NextResponse.json({
      status: "connected",
      db: isDatabaseConnected() ? "connected" : "disconnected",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        status: "connection_failed",
        db: "disconnected",
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
