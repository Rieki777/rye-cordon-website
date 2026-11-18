// Modal GPU jobs (heavy denoise, mattes, upscales; enhance.md section 5): a
// stub until the GPU work is built. It refuses every job before any money
// moves, so a route pointed at it fails clearly instead of silently.
import type { Adapter, Done, Failed, Running } from "../adapter.ts";
import { ProviderRefused } from "../errors.ts";

const NOT_YET = "Modal GPU jobs aren't built yet";

export class ModalStub implements Adapter {
  readonly provider = "modal" as const;

  async submit(): Promise<Done | Running> {
    throw new ProviderRefused("modal", NOT_YET);
  }

  async poll(): Promise<Done | Running | Failed> {
    throw new ProviderRefused("modal", NOT_YET);
  }

  async cancel(): Promise<void> {}

  async download(): Promise<Response> {
    throw new ProviderRefused("modal", NOT_YET);
  }

  async check(): Promise<void> {
    throw new ProviderRefused("modal", NOT_YET);
  }
}
