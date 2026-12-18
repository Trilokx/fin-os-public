import { useEffect, useState } from 'react';

/** De waarde van een korte pauze geleden: zoeken bij elke toetsaanslag is zonde van de server. */
export function useVertraagd<T>(waarde: T, ms = 300): T {
  const [vertraagd, setVertraagd] = useState(waarde);
  useEffect(() => {
    const timer = setTimeout(() => setVertraagd(waarde), ms);
    return () => clearTimeout(timer);
  }, [waarde, ms]);
  return vertraagd;
}
