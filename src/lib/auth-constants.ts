export interface AllowedMember {
  email: string;
  name: 'Pawan' | 'Dev';
  phone: string;
  role: 'admin';
  avatarColor: string;
}

export const ALLOWED_MEMBERS: readonly AllowedMember[] = [
  {
    email: 'pavankotiya142@gmail.com',
    name: 'Pawan',
    phone: '9111547890',
    role: 'admin',
    avatarColor: '#4f46e5',
  },
  {
    email: 'devkotiya123@gmail.com',
    name: 'Dev',
    phone: '9630769191',
    role: 'admin',
    avatarColor: '#0f766e',
  },
] as const;

export const ALLOWED_EMAIL_SET = new Set(
  ALLOWED_MEMBERS.map((m) => m.email.toLowerCase())
);

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

export function getAllowedMember(email: string | null | undefined): AllowedMember | null {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return ALLOWED_MEMBERS.find((m) => m.email.toLowerCase() === normalized) ?? null;
}

export function isEmailAllowed(email: string | null | undefined): boolean {
  return getAllowedMember(email) !== null;
}
