import { describe, expect, it } from 'vitest';
import { dispatchServerAction, registerServerAction, serializeServerValue } from '../src/server.js';

const actionId = 'runtime-test:role-any-of';

function call(principal: { id: string; roles: string[]; permissions: string[] }): Promise<Response> {
  return Promise.resolve(dispatchServerAction(new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(actionId)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/vnd.vx.action+json' },
    body: serializeServerValue({ args: [] })
  }), { expectedOrigin: 'https://vx.test', locals: { principal } }));
}

describe('server action role and permission semantics', () => {
  registerServerAction({
    id: actionId, name: 'roleAnyOf', parameters: [],
    authorization: 'authenticated', roles: ['admin', 'editor'], permissions: ['posts:write', 'posts:publish'], csrf: 'disabled'
  }, async () => 'ok');

  it('accepts a principal holding any one of the declared roles', async () => {
    expect((await call({ id: 'u1', roles: ['editor'], permissions: ['posts:write', 'posts:publish'] })).status).toBe(200);
  });

  it('rejects a principal holding none of the declared roles', async () => {
    expect((await call({ id: 'u2', roles: ['viewer'], permissions: ['posts:write', 'posts:publish'] })).status).toBe(403);
  });

  it('still requires every declared permission', async () => {
    expect((await call({ id: 'u3', roles: ['admin'], permissions: ['posts:write'] })).status).toBe(403);
  });
});
