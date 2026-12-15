declare module 'ola' {
  interface OlaInstance {
    value: number;
    set: (value: number, time?: number) => void;
  }
  export default function Ola(initial: number, time?: number): OlaInstance;
}
