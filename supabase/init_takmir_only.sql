-- Fresh mosque init: creates one initial takmir account while leaving events and treasury empty
-- Login: takmir_masjid / Amanah2026!

insert into public.amanah_accounts (pseudonym, role, password_hash, consent_version, retention_days)
values (
  'takmir_masjid',
  'takmir',
  'scrypt$f4dbb7e241b6a91fc261934928aa67e6$1055d1e176620453353a6f83c6ff5e889dc56e7a04da33c8a647fe8d5272b92b37aa8e375a5db8bc77c0d6f5290bba733acd4563531d1f5f74e3d8a3c51607b3',
  'amanah-v1.0',
  365
)
on conflict (pseudonym) do nothing;
