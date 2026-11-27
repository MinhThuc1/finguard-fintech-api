export interface WalletSummary {
  id: string;
  balance: string;
  currency: string;
  status: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  wallet?: WalletSummary | null;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  user: AuthUser;
}
