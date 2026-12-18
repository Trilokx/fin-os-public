import { type ClassValue, clsx } from 'clsx';

/** Klassen samenvoegen; lege en onwaar-waarden vallen weg. */
export const cx = (...invoer: ClassValue[]): string => clsx(invoer);
