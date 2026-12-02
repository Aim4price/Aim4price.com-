import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { CreditLimitError } from '../../../../lib/business-credits';
import { removeReceivedShare } from '../../../../lib/remove-received-share';
import { isTrustedRequestOrigin } from '../../../../lib/trusted-request-origin';

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'), request.nextUrl.origin)) {
    return NextResponse.json({ error: 'Invalid origin.' }, { status: 403 });
  }
  const session = await getServerSession({ requireActive: false, allowDealerApp: true, allowOwnerApp: true });
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Sign in to remove a share.' }, { status: 401 });
  }
  try {
    if (!await removeReceivedShare(params.id, session.user)) {
      return NextResponse.json({ error: 'Invalid share.' }, { status: 400 });
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof CreditLimitError) {
      return NextResponse.json({ error: error.message }, { status: 402 });
    }
    throw error;
  }
}
