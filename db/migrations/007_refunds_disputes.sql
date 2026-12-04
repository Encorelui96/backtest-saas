-- What a refunded or disputed recharge credited is taken back once per payment and kind of credit,
-- even if Stripe sends its event twice: reason stripe-back:<payment intent id>.
CREATE UNIQUE INDEX IF NOT EXISTS credits_one_takeback ON credit_ledger (reason, kind) WHERE reason LIKE 'stripe-back:%';
