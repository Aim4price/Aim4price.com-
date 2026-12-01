import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { canViewLiveAssetLead, deleteDeclinedAssetLead, markReceivedGroupOpened, normalizeLeadStatus, updateAssetLeadStatus } from '../../../../lib/partner-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: {
    leadId: string;
  };
};

type UpdateLeadBody = {
  status?: unknown;
  groupOpened?: boolean;
};

function unauthorized() {
  return NextResponse.json({ ok: false, error: 'You must be signed in.' }, { status: 401 });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const session = await getServerSession({ allowBusiness: true, allowDealerApp: true });

  if (!session?.user?.id) {
    return unauthorized();
  }

  let body: UpdateLeadBody;

  try {
    body = (await request.json()) as UpdateLeadBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Send a valid lead status.' }, { status: 400 });
  }

  try {
    if (body?.groupOpened === true) {
      const found = await markReceivedGroupOpened(session.user.id, context.params.leadId);
      return found ? NextResponse.json({ ok: true }) : NextResponse.json({ ok: false, error: 'Share not found.' }, { status: 404 });
    }

    const status = normalizeLeadStatus(body?.status);
    if (!status) {
      return NextResponse.json({ ok: false, error: 'Choose a valid lead status.' }, { status: 400 });
    }

    const lead = await updateAssetLeadStatus({
      currentUserId: session.user.id,
      leadId: context.params.leadId,
      status,
    });

    return NextResponse.json({ ok: true, lead });
  } catch (error) {
    if (error instanceof Error && error.message === 'LEAD_NOT_FOUND') {
      return NextResponse.json({ ok: false, error: 'Lead not found.' }, { status: 404 });
    }

    if (error instanceof Error && error.message === 'LEAD_FORBIDDEN') {
      return NextResponse.json({ ok: false, error: 'You cannot update this lead.' }, { status: 403 });
    }

    console.error('asset lead PATCH failed', error);
    return NextResponse.json({ ok: false, error: 'Failed to update lead.' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const session = await getServerSession({ allowBusiness: true, allowDealerApp: true });

  if (!session?.user?.id) {
    return unauthorized();
  }

  try {
    await deleteDeclinedAssetLead({
      currentUserId: session.user.id,
      leadId: context.params.leadId,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'LEAD_NOT_FOUND') {
      return NextResponse.json({ ok: false, error: 'Shared asset not found.' }, { status: 404 });
    }

    if (error instanceof Error && error.message === 'LEAD_FORBIDDEN') {
      return NextResponse.json({ ok: false, error: 'You cannot remove this shared asset.' }, { status: 403 });
    }

    if (error instanceof Error && error.message === 'LEAD_DELETE_REQUIRES_DECLINED') {
      return NextResponse.json({ ok: false, error: 'The share must be declined before it can be removed.' }, { status: 400 });
    }

    console.error('asset lead DELETE failed', error);
    return NextResponse.json({ ok: false, error: 'Could not remove the shared asset.' }, { status: 500 });
  }
}

export async function HEAD(request: NextRequest, { params }: RouteContext) {
  const session = await getServerSession({ allowBusiness: true, allowDealerApp: true, allowOwnerApp: true });
  if (!session?.user?.id) return new NextResponse(null, {status: 401});
  const allowed = await canViewLiveAssetLead(session.user.id, params.leadId, request.nextUrl.searchParams.get('asset'));
  return new NextResponse(null, {status: allowed ? 204 : 404, headers: {'Cache-Control':'private, no-store'}});
}
