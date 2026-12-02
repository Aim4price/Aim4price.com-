import { getAccountProfile } from '../../../../lib/account-profile';
import { NextRequest, NextResponse } from "next/server";
import { setDiscoveryParticipation } from "../../../../lib/asset-discovery";
import { getServerSession } from "../../../../lib/auth-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowOwnerApp: true });
  if (!session?.user?.id) {
    return NextResponse.json(
      { ok: false, error: "You must be signed in." },
      { status: 401 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    enabled?: unknown;
  } | null;
  if (typeof body?.enabled !== "boolean") {
    return NextResponse.json(
      { ok: false, error: "Choose whether to participate in Discovery." },
      { status: 400 },
    );
  }

  try {
    const profile = await getAccountProfile(session.user);
    if (profile.accountStatus !== "active" || !["owner", "dealer", "business"].includes(profile.accountType)) {
      return NextResponse.json(
        {
          ok: false,
          error: "An active owner or business account is required.",
        },
        { status: 403 },
      );
    }

    const access = await setDiscoveryParticipation({
      userId: session.user.id,
      enabled: body.enabled,
    });
    return NextResponse.json({ ok: true, access });
  } catch (error) {
    console.error("asset-discovery participation PATCH failed", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update Discovery participation." },
      { status: 500 },
    );
  }
}
