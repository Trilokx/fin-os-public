/**
 * Klopt ons saldo met de bank?
 *
 * Bij elke bank-sync bewaart Actual het saldo dat de bank meldt. Onze eigen
 * optelling van alle transacties moet daar precies op uitkomen; zo niet, dan
 * ontbreekt er een boeking of staat er een te veel. Dit is de sterkste
 * controle die we hebben, want de bank is de bron. Er zijn geen extra
 * bankaanroepen voor nodig.
 *
 * Rekeningen zonder banksaldo (handmatig, creditcard-export, spaarpotten)
 * zijn niet te controleren en worden ook niet als "in orde" getoond.
 */
import type { BankStatus } from '@finos/shared';
import type { Boek } from './boek';
import type { Account } from './types';

export function bankStatus(boek: Boek, rekening: Account): BankStatus | null {
  if (rekening.balance_current === null) return null;
  const verschil = rekening.balance_current - boek.saldo(rekening.id);
  return { status: verschil === 0 ? 'klopt' : 'wijkt-af', bank: rekening.balance_current, verschil };
}

export interface BankControle {
  /** Namen van de rekeningen die precies kloppen. */
  klopt: string[];
  wijktAf: { naam: string; verschil: number }[];
}

/** Alle open rekeningen met een banksaldo, ook de verborgen (zoals PayPal): het zijn echte bankrekeningen. */
export function bankControle(boek: Boek): BankControle {
  const uitkomst: BankControle = { klopt: [], wijktAf: [] };
  for (const rekening of boek.rekeningen) {
    if (rekening.closed) continue;
    const status = bankStatus(boek, rekening);
    if (!status) continue;
    if (status.status === 'klopt') uitkomst.klopt.push(rekening.name);
    else uitkomst.wijktAf.push({ naam: rekening.name, verschil: status.verschil });
  }
  return uitkomst;
}
