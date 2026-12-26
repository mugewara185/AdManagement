import mongoose from "mongoose";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface HealthCheckResponse {
  status: "ok";
  timestamp: string;
  db: "connected" | "disconnected";
}

export async function GET(): Promise<NextResponse<HealthCheckResponse>> {
  const isConnected = mongoose.connection.readyState === 1;

  return NextResponse.json(
    {
      status: "ok",
      timestamp: new Date().toISOString(),
      db: isConnected ? "connected" : "disconnected",
    },
    { status: 200 },
  );
}
