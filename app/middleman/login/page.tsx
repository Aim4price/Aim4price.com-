import { redirect } from 'next/navigation';

export default function FormerAppLogin() {
  redirect('/auth?returnTo=%2Fworkspace#login');
}
