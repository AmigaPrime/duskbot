import { createApi, fetchTransport } from "./api";
import { mockTransport } from "./mock";

const mock = import.meta.env.DEV && import.meta.env.VITE_ARTIFACTS_MOCK === "1";

export const api = createApi(mock ? mockTransport : fetchTransport);
