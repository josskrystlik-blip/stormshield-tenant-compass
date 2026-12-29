declare module "geoip-country" {
  export interface Lookup {
    country: string;
    name?: string;
    continent?: string;
  }
  export function lookup(ip: string | number): Lookup | null;
  const geoipCountry: {
    lookup: (ip: string | number) => Lookup | null;
  };
  export default geoipCountry;
}
