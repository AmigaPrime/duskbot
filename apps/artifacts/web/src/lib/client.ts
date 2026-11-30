import { createApi, fetchTransport, type Transport } from "./api";

const mock = import.meta.env.DEV && import.meta.env.VITE_ARTIFACTS_MOCK === "1";

const mockTransport: Transport = async (...args) => (await import("./mock")).mockTransport(...args);

export const api = createApi(mock ? mockTransport : fetchTransport);
