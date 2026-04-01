import { http, HttpResponse } from "msw";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const GW_BASE = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://127.0.0.1:8000";
const ACL_BASE = process.env.NEXT_PUBLIC_ACL_SERVICE_URL ?? "http://127.0.0.1:8004";

export const handlers = [
  http.get(`${ACL_BASE}/api/v1/acl/policies`, () => HttpResponse.json([])),
  http.get(`${GW_BASE}/api/v1/roles/`, () =>
    HttpResponse.json({
      roles: [
        {
          id: "33333333-3333-3333-3333-333333333333",
          name: "member",
          description: null,
          permissions: [],
          created_at: "2020-01-01T00:00:00Z",
          updated_at: "2020-01-01T00:00:00Z",
          tenant_id: null,
        },
      ],
      skip: 0,
      limit: 50,
      total: 1,
      has_previous: false,
      has_next: false,
    })
  ),
  http.get(`${USER_BASE}/api/v1/users`, () =>
    HttpResponse.json({
      items: [
        {
          id: "11111111-1111-1111-1111-111111111111",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          email: "alice@example.com",
          first_name: "Alice",
          last_name: "User",
          gender: "unspecified",
          is_active: true,
          deleted_at: null,
          sociacl_attributes: null,
        },
      ],
      total: 1,
      limit: 10,
      offset: 0,
    })
  ),
  http.post(`${USER_BASE}/api/v1/groups`, async () =>
    HttpResponse.json(
      {
        id: "22222222-2222-2222-2222-222222222222",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        name: "g1",
        description: null,
        role_id: "33333333-3333-3333-3333-333333333333",
      },
      { status: 201 }
    )
  ),
];
