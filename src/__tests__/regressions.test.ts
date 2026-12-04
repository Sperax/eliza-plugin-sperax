/**
 * Regression tests for money-handling bugs: exact amount parsing, slippage
 * scaling, per-transaction cap, reverted-receipt handling and the collateral
 * ratio. These use the real viem helpers (no viem mock).
 */

import { describe, it, expect, vi } from 'vitest';

vi.mock('@elizaos/core', () => ({
  Service: class Service {
    static serviceType = 'base';
  },
  logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
}));

import { mintUSDsAction, redeemUSDsAction, parseAmountText } from '../actions';
import { SperaxService } from '../services/SperaxService';
import { COLLATERAL_TOKENS, SPERAX_CONTRACTS } from '../types';

function runtimeWith(service: unknown, settings: Record<string, string> = {}) {
  return {
    getService: () => service,
    getSetting: (k: string) => settings[k],
  } as any;
}

const msg = (text: string) => ({ content: { text } }) as any;

describe('parseAmountText', () => {
  it('parses exactly, without float error', () => {
    expect(parseAmountText('mint 0.1 usds', 6)?.units).toBe(100_000n);
    expect(parseAmountText('mint 33.33 usds', 18)?.units).toBe(33_330_000_000_000_000_000n);
  });
  it('truncates beyond token precision instead of rounding up', () => {
    expect(parseAmountText('mint 1.9999999 usds', 6)?.units).toBe(1_999_999n);
  });
  it('rejects missing and zero amounts', () => {
    expect(parseAmountText('mint some usds', 6)).toBeNull();
    expect(parseAmountText('mint 0 usds', 6)).toBeNull();
  });
});

describe('mintUSDsAction', () => {
  it('passes a 1% slippage floor scaled from 6 to 18 decimals', async () => {
    const service = { hasWallet: () => true, mintUSDs: vi.fn(async () => ({ success: true, txHash: '0xabc' })) };
    await mintUSDsAction.handler(runtimeWith(service), msg('mint 100 usds with usdc'), undefined, undefined, undefined);
    const params = (service.mintUSDs.mock.calls[0] as any[])[0];
    expect(params.amount).toBe(100_000_000n);
    expect(params.minUSDsAmount).toBe(99n * 10n ** 18n);
  });

  it('refuses amounts above the per-transaction cap without sending a transaction', async () => {
    const service = { hasWallet: () => true, mintUSDs: vi.fn(async () => ({ success: true, txHash: '0xabc' })) };
    const result = await mintUSDsAction.handler(runtimeWith(service), msg('mint 5000 usds'), undefined, undefined, undefined);
    expect(result).toMatchObject({ success: false });
    expect(service.mintUSDs).not.toHaveBeenCalled();
  });

  it('honours SPERAX_MAX_TX_AMOUNT', async () => {
    const service = { hasWallet: () => true, mintUSDs: vi.fn(async () => ({ success: true, txHash: '0xabc' })) };
    await mintUSDsAction.handler(
      runtimeWith(service, { SPERAX_MAX_TX_AMOUNT: '10000' }),
      msg('mint 5000 usds'),
      undefined,
      undefined,
      undefined
    );
    expect(service.mintUSDs).toHaveBeenCalledOnce();
  });
});

describe('redeemUSDsAction', () => {
  it('refuses amounts above the cap before quoting or sending', async () => {
    const service = { hasWallet: () => true, getRedeemQuote: vi.fn(), redeemUSDs: vi.fn() };
    const result = await redeemUSDsAction.handler(runtimeWith(service), msg('redeem 5000 usds'), undefined, undefined, undefined);
    expect(result).toMatchObject({ success: false });
    expect(service.redeemUSDs).not.toHaveBeenCalled();
  });
});

function serviceWithClients(opts: { receiptStatus: string; reads?: (args: any) => bigint }) {
  const service = new SperaxService() as any;
  service.account = { address: '0x742d35Cc6634C0532925a3b844Bc9e7595f2bD95' };
  service.walletClient = { writeContract: vi.fn(async () => '0x' + '1'.repeat(64)) };
  service.publicClient = {
    waitForTransactionReceipt: vi.fn(async () => ({ status: opts.receiptStatus, gasUsed: 1n })),
    readContract: vi.fn(async (args: any) => (opts.reads ? opts.reads(args) : 0n)),
  };
  return service as SperaxService;
}

describe('reverted transactions are not reported as success', () => {
  const deadline = Math.floor(Date.now() / 1000) + 3600;

  it('mintUSDs', async () => {
    const service = serviceWithClients({ receiptStatus: 'reverted' });
    const r = await service.mintUSDs({ collateral: 'USDC', amount: 1n, minUSDsAmount: 1n, deadline });
    expect(r.success).toBe(false);
  });
  it('redeemUSDs', async () => {
    const service = serviceWithClients({ receiptStatus: 'reverted' });
    const r = await service.redeemUSDs({ collateral: 'USDC', usdsAmount: 1n, minCollateralAmount: 1n, deadline });
    expect(r.success).toBe(false);
  });
  it('optInToRebase', async () => {
    const service = serviceWithClients({ receiptStatus: 'reverted' });
    expect((await service.optInToRebase()).success).toBe(false);
  });
  it('still succeeds when the receipt is successful', async () => {
    const service = serviceWithClients({ receiptStatus: 'success' });
    expect((await service.optInToRebase()).success).toBe(true);
  });
});

describe('getProtocolInfo collateral ratio', () => {
  it('compares 6-decimal collateral against 18-decimal USDs supply', async () => {
    const supply = 1_000n * 10n ** 18n;
    const service = serviceWithClients({
      receiptStatus: 'success',
      reads: (a) => {
        if (a.functionName === 'totalSupply') return supply;
        if (a.address === COLLATERAL_TOKENS.USDC && a.args?.[0] === SPERAX_CONTRACTS.Vault) return 1_000n * 10n ** 6n;
        return 0n;
      },
    });
    const info = await service.getProtocolInfo();
    expect(info.collateralRatio).toBe('100%');
  });

  it('does not divide by zero when supply is zero', async () => {
    const service = serviceWithClients({ receiptStatus: 'success', reads: (a) => (a.functionName === 'totalSupply' ? 0n : 5n) });
    await expect(service.getProtocolInfo()).resolves.toMatchObject({ collateralRatio: 'n/a' });
  });
});
