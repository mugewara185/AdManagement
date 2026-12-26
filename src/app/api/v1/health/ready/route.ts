import mongoose from "mongoose";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface ReadinessCheckResponse {
  status: "ready" | "not_ready";
  timestamp: string;
  db: "connected" | "disconnected";
}

export async function GET(): Promise<NextResponse<ReadinessCheckResponse>> {
  const isConnected = mongoose.connection.readyState === 1;

  return NextResponse.json(
    {
      status: isConnected ? "ready" : "not_ready",
      timestamp: new Date().toISOString(),
      db: isConnected ? "connected" : "disconnected",
    },
    { status: isConnected ? 200 : 503 },
  );
}
