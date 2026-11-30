import { ARTIFACT_ROUTES as R } from "../../../../shared/artifacts.ts";
import type { Ctx, Deps } from "../context.ts";
import { route, send, type Route } from "../http.ts";

/** Sharing and membership: the owner only, and only a person signed in on the web; invites are matched at sign-in. */
export function shareRoutes(deps: Deps): Route<Ctx>[] {
  const { service } = deps;
  return [
    route<Ctx>("PUT", R.share, async (ctx, { id }) => {
      const { viewer } = await ctx.mutation();
      const record = await service.setShare(id!, viewer, await ctx.body());
      send(ctx.res, 200, { artifact: await service.meta(record, "owner", null) });
    }),
    route<Ctx>("GET", R.members, async (ctx, { id }) => {
      const viewer = await ctx.viewer();
      send(ctx.res, 200, { members: await service.members(id!, viewer) });
    }),
    route<Ctx>("POST", R.members, async (ctx, { id }) => {
      const { viewer } = await ctx.mutation();
      await service.invite(id!, viewer, await ctx.body());
      send(ctx.res, 201, { members: await service.members(id!, viewer) });
    }),
    route<Ctx>("PATCH", R.member, async (ctx, { id, memberId }) => {
      const { viewer } = await ctx.mutation();
      const body = await ctx.body();
      await service.changeRole(id!, viewer, memberId!, body.role);
      send(ctx.res, 200, { members: await service.members(id!, viewer) });
    }),
    route<Ctx>("DELETE", R.member, async (ctx, { id, memberId }) => {
      const { viewer } = await ctx.mutation();
      await service.removeMember(id!, viewer, memberId!);
      send(ctx.res, 200, { ok: true });
    }),
  ];
}
