import { http, HttpResponse } from "msw";
import { HYPERMESH_MARKETPLACE_TENANT_ID } from "./marketplace-fixture";

const USER_BASE =
  process.env.NEXT_PUBLIC_USER_SERVICE_URL ?? "http://127.0.0.1:8002";
const GW_BASE = process.env.NEXT_PUBLIC_CPEDGE_URL ?? "http://127.0.0.1:8000";
const ACL_BASE = process.env.NEXT_PUBLIC_ACL_SERVICE_URL ?? "http://127.0.0.1:8004";
const MKT_BASE =
  process.env.NEXT_PUBLIC_MARKETPLACE_SERVICE_URL ?? "http://127.0.0.1:8005";
const AI_BASE = process.env.NEXT_PUBLIC_AI_SERVICE_URL ?? "http://127.0.0.1:8006";
const PAY_BASE =
  process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? "http://127.0.0.1:8003";
const KEYS_BASE =
  process.env.NEXT_PUBLIC_API_KEYS_SERVICE_URL ?? "http://127.0.0.1:8007";
const ROUTER_BASE =
  process.env.NEXT_PUBLIC_HYPERMESH_GATEWAY_URL ?? "http://127.0.0.1:8011";

const portalHosts = [
  {
    id: "a6400000-0640-4000-8000-000000000001",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    class_id: "agx-large",
    host_org_id: "f1be0000-1ab5-4000-8000-000000000001",
    serial: "FYBER-AGX-01",
    path_b_state: "green",
    sell_state: "n/a",
    enrolled: true,
    last_heartbeat_at: "2020-01-02T00:00:00Z",
    last_path_b_at: "2020-01-02T00:00:00Z",
    tunnel_status: "allocated",
    tunnel_peer_set: true,
    tunnel_ack_applied: false,
  },
  {
    id: "a6400000-0640-4000-8000-000000000002",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    class_id: "agx-large",
    host_org_id: "f1be0000-1ab5-4000-8000-000000000001",
    serial: "FYBER-AGX-02",
    path_b_state: "never-run",
    sell_state: "n/a",
    enrolled: false,
    last_heartbeat_at: null,
    last_path_b_at: null,
    tunnel_status: "none",
    tunnel_peer_set: false,
    tunnel_ack_applied: false,
  },
];

export const handlers = [
  http.get(
    `${PAY_BASE}/api/v1/payments/stripe/stablecoin-checkout/config`,
    () => HttpResponse.json({ enabled: false }),
  ),

  http.get(`${GW_BASE}/auth/enrollment/marketplace`, () => HttpResponse.json({
    tenant_id: HYPERMESH_MARKETPLACE_TENANT_ID,
  })),
  http.get(`${ACL_BASE}/api/v1/acl/policies`, () => HttpResponse.json([])),
  http.get(`${ACL_BASE}/api/v1/acl/sociacl/shares`, () => HttpResponse.json([])),
  http.post(`${ACL_BASE}/api/v1/acl/sociacl/shares`, async () =>
    HttpResponse.json(
      {
        share_id: "77777777-7777-7777-7777-777777777777",
        token: "tok_preview_share_xxxxxxxx",
        public: {
          share_id: "77777777-7777-7777-7777-777777777777",
          mode: "release_if_match",
          active: true,
          resource_kind: "attribute_bundle",
          expires_at: null,
          uses_remaining: null,
        },
      },
      { status: 201 }
    )
  ),
  http.post(`${ACL_BASE}/api/v1/acl/sociacl/evaluate`, async ({ request }) => {
    const body = (await request.json()) as {
      token?: string;
      context?: { verification_level?: number | null };
    };
    if ((body.context?.verification_level ?? 0) < 2) {
      return HttpResponse.json({
        decision: "deny",
        reason_code: "verification_level",
        matched_predicates: [],
      });
    }
    return HttpResponse.json({
      decision: "allow",
      reason_code: "released",
      matched_predicates: ["min_verification_level"],
    });
  }),
  http.post(`${GW_BASE}/auth/switch-tenant`, async ({ request }) => {
    const body = (await request.json()) as { tenant_id?: string };
    return HttpResponse.json({
      access_token: `tenant-session:${body.tenant_id ?? "unknown"}`,
      refresh_token: null,
      expires_in: 900,
      token_type: "Bearer",
    });
  }),
  http.post(`${GW_BASE}/auth/siwe/nonce`, async ({ request }) => {
    const body = (await request.json()) as { address?: string; chain_id?: number };
    const address = body.address ?? "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const chainId = body.chain_id ?? 1;
    return HttpResponse.json({
      nonce: "siwe-nonce-1",
      issued_at: "2026-01-01T00:00:00Z",
      domain: "localhost",
      uri: "http://localhost",
      statement: "Bind this wallet to the identified Keycloak person.",
      version: "1",
      chain_id: chainId,
      message: `localhost wants you to sign in with your Ethereum account:\n${address}`,
    });
  }),
  http.post(`${GW_BASE}/auth/siwe/bind`, async ({ request }) => {
    const body = (await request.json()) as { message?: string };
    const match = /0x[a-fA-F0-9]{40}/.exec(body.message ?? "");
    return HttpResponse.json({
      keycloak_sub: "kc-sub",
      email: "renter@test.hyperme.sh",
      wallet_address: match?.[0] ?? "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      bound: true,
    });
  }),
  http.post(`${GW_BASE}/auth/enrollment/grant`, async ({ request }) => {
    const body = (await request.json()) as { held_roles?: string[] };
    const granted = (body.held_roles ?? ["renter"]).filter(
      (role) => role !== "org_admin"
    );
    return HttpResponse.json({
      granted,
      refused: [],
      wallet_address: null,
      device_enrolled: false,
      renter: granted.includes("renter")
        ? {
            tenant_membership: true,
            group: "renter",
            api_key_prefix: "enroll",
            can_checkout: true,
            can_see_leases: true,
            can_mint_keys: true,
          }
        : null,
      host: granted.includes("host")
        ? {
            organization_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0008",
            group: "host",
            device_enrolled: false,
          }
        : null,
      org_admin: null,
    });
  }),
  http.get(`${GW_BASE}/api/v1/tenants/`, () =>
    HttpResponse.json({
      tenants: [
        {
          id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001",
          name: "Acme",
          subdomain: "acme.fsrapp.com",
          is_active: true,
          custom_domain: null,
          custom_domain_status: "failed",
          features: [],
          subscription_id: null,
          created_at: "2020-01-01T00:00:00Z",
          updated_at: "2020-01-01T00:00:00Z",
        },
        {
          id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002",
          name: "Globex",
          subdomain: "globex.fsrapp.com",
          is_active: true,
          custom_domain: null,
          custom_domain_status: "failed",
          features: [],
          subscription_id: null,
          created_at: "2020-01-01T00:00:00Z",
          updated_at: "2020-01-01T00:00:00Z",
        },
      ],
      skip: 0,
      limit: 100,
      total: 2,
      has_previous: false,
      has_next: false,
    })
  ),
  http.post(`${GW_BASE}/api/v1/tenants/`, async () =>
    HttpResponse.json(
      { id: "cccccccc-cccc-cccc-cccc-cccccccc0003" },
      { status: 201 }
    )
  ),
  http.get(`${GW_BASE}/api/v1/app_configuration/`, () =>
    HttpResponse.json({
      is_multi_tenant_enabled: true,
      multi_tenancy_strategy: "shared",
      host_main_domain: "fsrapp.com",
      is_user_logged_in: true,
      user_preferences: null,
      current_tenant: null,
      environment: "development",
      enabled_sso_providers: [],
      branding: null,
    })
  ),
  http.get(`${GW_BASE}/api/v1/account/me`, () =>
    HttpResponse.json({
      id: "11111111-1111-1111-1111-111111111111",
      first_name: "Alice",
      last_name: "User",
      email: "alice@example.com",
      gender: "unspecified",
      role_id: "33333333-3333-3333-3333-333333333333",
      is_active: true,
      activated_at: "2020-01-01T00:00:00Z",
      image_url: null,
      created_at: "2020-01-01T00:00:00Z",
      updated_at: "2020-01-01T00:00:00Z",
      tenant_id: "00000000-0000-0000-0000-000000000001",
      sso_provider_id: null,
      keycloak_sub: "kc-sub-1",
      role: {
        id: "33333333-3333-3333-3333-333333333333",
        name: "admin",
        description: null,
        permissions: [],
        created_at: "2020-01-01T00:00:00Z",
        updated_at: "2020-01-01T00:00:00Z",
        tenant_id: null,
      },
      subscription: null,
    })
  ),
  http.put(
    `${GW_BASE}/api/v1/ai/set_model_preference/:model_name`,
    () => new HttpResponse(null, { status: 204 })
  ),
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
          role_id: "33333333-3333-3333-3333-333333333333",
        },
      ],
      total: 1,
      limit: 10,
      offset: 0,
    })
  ),
  http.get(`${USER_BASE}/api/v1/groups`, () =>
    HttpResponse.json({
      items: [
        {
          id: "22222222-2222-2222-2222-222222222222",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          name: "Ops",
          description: "Operations",
          role_id: "33333333-3333-3333-3333-333333333333",
        },
        {
          id: "22222222-2222-2222-2222-222222222201",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          name: "host",
          description: "Host",
          role_id: "33333333-3333-3333-3333-333333333333",
        },
        {
          id: "22222222-2222-2222-2222-222222222202",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          name: "renter",
          description: "Renter",
          role_id: "33333333-3333-3333-3333-333333333333",
        },
        {
          id: "22222222-2222-2222-2222-222222222203",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          name: "billing",
          description: "Billing",
          role_id: "33333333-3333-3333-3333-333333333333",
        },
        {
          id: "22222222-2222-2222-2222-222222222204",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          name: "ir",
          description: "IR door",
          role_id: "33333333-3333-3333-3333-333333333333",
        },
        {
          id: "22222222-2222-2222-2222-222222222205",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          name: "ir_export",
          description: "IR receipts",
          role_id: "33333333-3333-3333-3333-333333333333",
        },
      ],
      total: 6,
      limit: 50,
      offset: 0,
    })
  ),
  http.get(`${USER_BASE}/api/v1/groups/:group_id`, ({ params }) =>
    HttpResponse.json({
      id: String(params.group_id),
      tenant_id: "00000000-0000-0000-0000-000000000001",
      name: "Ops",
      description: "Operations",
      role_id: "33333333-3333-3333-3333-333333333333",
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
  http.get(`${USER_BASE}/api/v1/organizations`, () =>
    HttpResponse.json({
      items: [
        {
          id: "44444444-4444-4444-4444-444444444444",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          legal_name: "Acme LLC",
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    })
  ),
  http.get(
    `${USER_BASE}/api/v1/organizations/:organization_id`,
    ({ params }) =>
      HttpResponse.json({
        id: String(params.organization_id),
        tenant_id: "00000000-0000-0000-0000-000000000001",
        legal_name: "Acme LLC",
      })
  ),
  http.post(`${USER_BASE}/api/v1/organizations`, async () =>
    HttpResponse.json(
      {
        id: "55555555-5555-5555-5555-555555555555",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        legal_name: "New Org",
      },
      { status: 201 }
    )
  ),
  http.post(
    `${USER_BASE}/api/v1/users/:user_id/groups/:group_id`,
    () => HttpResponse.json({ id: "66666666-6666-6666-6666-666666666666" }, { status: 201 })
  ),
  http.patch(`${USER_BASE}/api/v1/users/:user_id/assign_role`, async ({ params }) =>
    HttpResponse.json(
      {
        id: String(params.user_id),
        tenant_id: "00000000-0000-0000-0000-000000000001",
        email: "alice@example.com",
        first_name: "Alice",
        last_name: "User",
        gender: "unspecified",
        is_active: true,
        deleted_at: null,
        sociacl_attributes: null,
        role_id: "33333333-3333-3333-3333-333333333333",
      },
      { status: 202 }
    )
  ),
  http.patch(`${USER_BASE}/api/v1/users/:user_id/remove_role`, async ({ params }) =>
    HttpResponse.json(
      {
        id: String(params.user_id),
        tenant_id: "00000000-0000-0000-0000-000000000001",
        email: "alice@example.com",
        first_name: "Alice",
        last_name: "User",
        gender: "unspecified",
        is_active: true,
        deleted_at: null,
        sociacl_attributes: null,
        role_id: null,
      },
      { status: 202 }
    )
  ),
  http.get(`${MKT_BASE}/api/v1/marketplace/listings`, ({ request }) => {
    const u = new URL(request.url);
    const mine = u.searchParams.get("mine") === "true";
    const lt = u.searchParams.get("listing_type");
    const allItems = [
      {
        id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        seller_id: "11111111-1111-1111-1111-111111111111",
        title: "Test plugin",
        description: "",
        listing_type: "plugin",
        price_type: "free",
        price_amount: null,
        metadata: {},
        is_public: true,
      },
      {
        id: "99999999-9999-9999-9999-999999999999",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        seller_id: "11111111-1111-1111-1111-111111111111",
        title: "Agent bot",
        description: "",
        listing_type: "agent",
        price_type: "free",
        price_amount: null,
        metadata: {},
        is_public: true,
      },
    ];
    const filtered = lt
      ? allItems.filter((i) => i.listing_type === lt)
      : allItems;
    return HttpResponse.json({
      items: mine ? [] : filtered,
      total: mine ? 0 : filtered.length,
      limit: 50,
      offset: 0,
    });
  }),
  http.post(`${MKT_BASE}/api/v1/marketplace/listings`, async () =>
    HttpResponse.json(
      {
        id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        seller_id: "11111111-1111-1111-1111-111111111111",
        title: "new",
        description: "",
        listing_type: "plugin",
        price_type: "free",
        price_amount: null,
        metadata: {},
        is_public: false,
      },
      { status: 201 }
    )
  ),
  http.post(
    new RegExp(
      `${MKT_BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/api/v1/marketplace/listings/[^/]+/purchase`
    ),
    async () =>
      HttpResponse.json(
        {
          id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
          listing_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          buyer_id: "11111111-1111-1111-1111-111111111111",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          status: "completed",
          license_key: "test-license-key",
        },
        { status: 201 }
      )
  ),
  http.get(`${AI_BASE}/api/v1/ai/usage/history`, () =>
    HttpResponse.json({
      items: [
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
          created_at: "2020-01-01T00:00:00Z",
          user_id: "11111111-1111-1111-1111-111111111111",
          model: "gpt-test",
          input_tokens: 1,
          output_tokens: 2,
          cost_usd: "0.000001",
          billing_mode: "none",
          budget_id: null,
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    })
  ),
  http.get(`${AI_BASE}/api/v1/ai/usage/summary`, () =>
    HttpResponse.json({
      total_cost_usd: "0.01",
      total_input_tokens: 10,
      total_output_tokens: 20,
    })
  ),
  http.post(`${AI_BASE}/api/v1/ai/inference`, async () =>
    HttpResponse.json({
      text: "ok",
      model: "m",
      input_tokens: 1,
      output_tokens: 1,
      cost_usd: "0",
      inference_id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
    })
  ),
  http.get(`${PAY_BASE}/api/v1/budgets`, () =>
    HttpResponse.json({
      items: [],
      total: 0,
      limit: 50,
      offset: 0,
    })
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id/receipt-provenance`, ({ params }) =>
    HttpResponse.json({ lease_id: String(params.lease_id), billing_record_id: null,
      ruleset_version: null, throughput_map_version: null })
  ),
  http.get(`${PAY_BASE}/api/v1/payments/billing-records`, () =>
    HttpResponse.json({
      items: [
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddd0001",
          status: "succeeded",
          amount: 2500,
          currency: "usd",
          payment_type: "stripe_checkout",
          extra_metadata: {},
          stripe_session_id: "cs_test_paid_1",
          created_at: "2020-01-02T00:00:00Z",
        },
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddd0002",
          status: "pending",
          amount: null,
          currency: "usd",
          payment_type: "stripe_checkout",
          extra_metadata: {},
          stripe_session_id: "cs_test_pending_1",
          created_at: "2020-01-01T00:00:00Z",
        },
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddd0004",
          status: "succeeded",
          amount: 2000,
          currency: "usd",
          payment_type: "stripe_invoice",
          extra_metadata: { invoice_id: "in_test_paid_1" },
          stripe_session_id: null,
          stripe_subscription_id: "sub_inv_1",
          created_at: "2020-01-03T00:00:00Z",
        },
        {
          id: "dddddddd-dddd-dddd-dddd-dddddddd0005",
          status: "recorded",
          amount: null,
          currency: "usd",
          payment_type: "usage_meter",
          extra_metadata: {
            usage_identifier: "usage-ui-1",
            quantity: 3,
          },
          stripe_session_id: null,
          created_at: "2020-01-04T00:00:00Z",
        },
      ],
      total: 4,
      limit: 50,
      offset: 0,
    })
  ),
  http.get(
    `${PAY_BASE}/api/v1/payments/billing-records/:billing_record_id`,
    ({ params }) =>
      HttpResponse.json({
        id: String(params.billing_record_id),
        status: String(params.billing_record_id).startsWith("b111")
          ? "pending"
          : "succeeded",
        amount: 2500,
        currency: "usd",
        payment_type: "stripe_checkout",
        extra_metadata: {},
        stripe_session_id: String(params.billing_record_id).startsWith("b111")
          ? null
          : "cs_test_paid_1",
        created_at: "2020-01-02T00:00:00Z",
      }),
  ),
  http.post(
    `${PAY_BASE}/api/v1/payments/usdc/lease-payments/:billing_record_id/test-credit`,
    ({ params }) =>
      HttpResponse.json({
        billing_record_id: String(params.billing_record_id),
        status: "succeeded",
        amount_cents: 1200,
        amount_atoms: 12000000,
        chain_id: 84532,
        test_credit_available: true,
      })
  ),
  http.post(`${PAY_BASE}/api/v1/payments/usage-records`, async () =>
    HttpResponse.json(
      {
        billing_record_id: "dddddddd-dddd-dddd-dddd-dddddddd0005",
        status: "recorded",
        quantity: 3,
        commitment_billing_record_id: "dddddddd-dddd-dddd-dddd-dddddddd0001",
        identifier: "usage-ui-1",
        stripe_meter_event_posted: false,
        stripe_meter_event_name: null,
      },
      { status: 201 }
    )
  ),
  http.get(`${USER_BASE}/api/v1/me/portal-controls`, () =>
    HttpResponse.json({
      org_admin: true,
      groups: ["host", "renter", "billing"],
      can_invite_members: true,
      can_assign_group: true,
      can_mint_keys: true,
      can_checkout: true,
      can_see_host_status: true,
      can_see_leases: true,
      can_use_ir_door: true,
      can_export_ir_receipts: true,
    })
  ),
  http.get(`${USER_BASE}/api/v1/groups/:group_id/members`, ({ params }) => {
    const groupId = String(params.group_id);
    if (
      groupId === "22222222-2222-2222-2222-222222222204" ||
      groupId === "22222222-2222-2222-2222-222222222205"
    ) {
      return HttpResponse.json({
        items: [],
        total: 0,
        limit: 50,
        offset: 0,
      });
    }
    return HttpResponse.json({
      items: [
        {
          user_id: "11111111-1111-1111-1111-111111111111",
          email: "alice@example.com",
          first_name: "Alice",
          last_name: "User",
          is_active: true,
          role_id: "33333333-3333-3333-3333-333333333333",
          group_id: groupId,
          group_name: "Ops",
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    });
  }),
  http.get(`${USER_BASE}/api/v1/users/:user_id/groups`, () =>
    HttpResponse.json({
      items: [
        {
          id: "22222222-2222-2222-2222-222222222222",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          name: "Ops",
          description: "Operations",
          role_id: "33333333-3333-3333-3333-333333333333",
        },
      ],
      total: 1,
      limit: 1,
      offset: 0,
    })
  ),
  http.delete(
    `${USER_BASE}/api/v1/users/:user_id/groups/:group_id`,
    () => new HttpResponse(null, { status: 204 })
  ),
  http.delete(
    `${USER_BASE}/api/v1/users/:user_id`,
    () => new HttpResponse(null, { status: 204 })
  ),
  http.post(`${USER_BASE}/api/v1/users`, async () =>
    HttpResponse.json(
      {
        id: "12121212-1212-1212-1212-121212121212",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        email: "new@example.com",
        first_name: "New",
        last_name: "Renter",
        gender: "unspecified",
        is_active: true,
        deleted_at: null,
        sociacl_attributes: null,
        role_id: null,
      },
      { status: 201 }
    )
  ),
  http.get(`${KEYS_BASE}/api/v1/api-keys`, () =>
    HttpResponse.json([
      {
        id: "abababab-abab-abab-abab-abababababab",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        key_prefix: "aa11bb22",
        name: "agent",
        scopes: [],
        created_at: "2020-01-01T00:00:00Z",
        revoked_at: null,
        purpose: "renter",
        last_used_at: "2020-06-01T00:00:00Z",
        mapped_lease: {
          lease_id: "1ea5e000-0000-4000-8000-000000000001",
          catalog_id: "llama-3.1-8b-q4",
        },
      },
      {
        id: "c0ffeeee-0000-4000-8000-0000000000aa",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        key_prefix: "ir11aa22",
        name: "ir-bot",
        scopes: [],
        created_at: "2020-01-01T00:00:00Z",
        revoked_at: null,
        purpose: "ir",
      },
    ])
  ),
  http.post(`${KEYS_BASE}/api/v1/api-keys`, async ({ request }) => {
    let purpose = "renter";
    let name: string | null = "new-key";
    try {
      const body = (await request.json()) as {
        purpose?: string;
        name?: string | null;
      };
      if (body.purpose) purpose = body.purpose;
      if (body.name !== undefined) name = body.name;
    } catch {
      /* keep defaults */
    }
    return HttpResponse.json(
      {
        id: "cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        key_prefix: "cc33dd44",
        name,
        scopes: [],
        created_at: "2020-01-01T00:00:00Z",
        revoked_at: null,
        secret_plaintext: "secret-once",
        api_key: "cc33dd44.secret-once",
        purpose,
      },
      { status: 201 }
    );
  }),
  http.delete(
    `${KEYS_BASE}/api/v1/api-keys/:key_id`,
    () => new HttpResponse(null, { status: 204 })
  ),
  http.patch(`${KEYS_BASE}/api/v1/api-keys/:key_id`, async ({ request }) => {
    const body = (await request.json()) as { name?: string | null };
    return HttpResponse.json({
      id: "abababab-abab-abab-abab-abababababab",
      tenant_id: "00000000-0000-0000-0000-000000000001",
      key_prefix: "aa11bb22",
      name: body.name ?? "agent",
      scopes: [],
      created_at: "2020-01-01T00:00:00Z",
      revoked_at: null,
      purpose: "renter",
      last_used_at: "2020-06-01T00:00:00Z",
      mapped_lease: {
        lease_id: "1ea5e000-0000-4000-8000-000000000001",
        catalog_id: "llama-3.1-8b-q4",
      },
    });
  }),
  http.get(`${GW_BASE}/api/v1/hypermesh/devices/:id/path-b/runs`, ({ params }) => {
    const id = String(params.id);
    if (id === "a6400000-0640-4000-8000-000000000001") {
      return HttpResponse.json({
        device_id: id,
        class_id: "agx-large",
        path_b_state: "green",
        last_path_b_at: "2020-01-02T00:00:00Z",
        runs: [],
      });
    }
    if (id === "a6400000-0640-4000-8000-000000000002") {
      return HttpResponse.json({
        device_id: id,
        class_id: "agx-large",
        path_b_state: "never-run",
        last_path_b_at: null,
        runs: [],
      });
    }
    return HttpResponse.json({ detail: "Device not found" }, { status: 404 });
  }),
  http.get(`${GW_BASE}/api/v1/hypermesh/path-b/runs/:run_id`, () =>
    HttpResponse.json({ detail: "Path B run not found" }, { status: 404 })
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/host-org`, () =>
    HttpResponse.json({
      host_org_id: "f1be0000-1ab5-4000-8000-000000000001",
      fleet_wide: false,
    })
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/host-org/devices`, () => HttpResponse.json(portalHosts)),
  http.get(`${GW_BASE}/api/v1/hypermesh/host-org/workloads`, () => HttpResponse.json([
    { device_id: portalHosts[0].id, host_name: portalHosts[0].serial, running: 1, awaiting_start: 0 },
  ])),
  http.get(`${GW_BASE}/api/v1/hypermesh/devices`, ({ request }) => {
    const view = new URL(request.url).searchParams.get("view");
    if (view === "portal") {
      return HttpResponse.json(portalHosts);
    }
    return HttpResponse.json([]);
  }),
  http.get(`${GW_BASE}/api/v1/hypermesh/leases`, () =>
    HttpResponse.json([
      {
        id: "1ea5e000-0000-4000-8000-000000000001",
        kind: "p2_loaded_model",
        status: "active",
        catalog_id: "llama-3.1-8b-q4",
        class_id: "agx-large",
        gross_cents: 1200,
        usage: { token_count: 0, loaded_hours: 0 },
        created_at: "2020-01-02T00:00:00Z",
        purpose: "renter",
        billing_record_id: "b1110000-0000-4000-8000-000000000001",
        payment_amount_atoms: 12000000,
        payment_test_credit_available: true,
      },
    ])
  ),
  http.post(`${GW_BASE}/api/v1/hypermesh/leases`, async () =>
    HttpResponse.json(
      {
        id: "1ea5e000-0000-4000-8000-000000000002",
        kind: "p2_loaded_model",
        status: "offered",
        catalog_id: "llama-3.1-8b-q4",
        class_id: "agx-large",
        gross_cents: 1200,
        usage: { token_count: 0, loaded_hours: 0 },
        created_at: "2020-01-02T00:00:00Z",
        purpose: "renter",
        billing_record_id: "b1110000-0000-4000-8000-000000000002",
        payment_amount_atoms: 12000000,
        payment_test_credit_available: true,
      },
      { status: 201 }
    )
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id/audit`, ({ params }) =>
    HttpResponse.json({
      events: [
        {
          event_id: "e0000000-0000-4000-8000-000000000001",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          lease_id: String(params.lease_id),
          status: "offered",
          kind: "p2_loaded_model",
          class_id: "agx-large",
          catalog_id: "llama-3.1-8b-q4",
          recorded_at: "2020-01-02T00:00:00Z",
          reason: "",
        },
        {
          event_id: "e0000000-0000-4000-8000-000000000002",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          lease_id: String(params.lease_id),
          status: "paid",
          kind: "p2_loaded_model",
          class_id: "agx-large",
          catalog_id: "llama-3.1-8b-q4",
          recorded_at: "2020-01-02T00:01:00Z",
          reason: "",
        },
        {
          event_id: "e0000000-0000-4000-8000-000000000003",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          lease_id: String(params.lease_id),
          status: "starting",
          kind: "p2_loaded_model",
          class_id: "agx-large",
          catalog_id: "llama-3.1-8b-q4",
          recorded_at: "2020-01-02T00:02:00Z",
          reason: "",
        },
        {
          event_id: "e0000000-0000-4000-8000-000000000004",
          tenant_id: "00000000-0000-0000-0000-000000000001",
          lease_id: String(params.lease_id),
          status: "active",
          kind: "p2_loaded_model",
          class_id: "agx-large",
          catalog_id: "llama-3.1-8b-q4",
          recorded_at: "2020-01-02T00:03:00Z",
          reason: "",
        },
      ],
    })
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id`, ({ params }) =>
    HttpResponse.json({
      id: String(params.lease_id),
      kind: "p2_loaded_model",
      status: "active",
      catalog_id: "llama-3.1-8b-q4",
      class_id: "agx-large",
      gross_cents: 1200,
      usage: { token_count: 0, loaded_hours: 0 },
      created_at: "2020-01-02T00:00:00Z",
      purpose: "renter",
      billing_record_id: "b1110000-0000-4000-8000-000000000001",
      payment_amount_atoms: 12000000,
      payment_test_credit_available: true,
    })
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/renter/hosts`, ({ request }) => {
    const catalogId = new URL(request.url).searchParams.get("catalog_id");
    const selling = {
      device_id: "a6400000-0640-4000-8000-000000000001",
      public_label: "agx-large a6400000",
      class_id: "agx-large",
      certified: true,
      online: true,
      sell_state: "selling",
    };
    if (!catalogId) {
      return HttpResponse.json([selling]);
    }
    if (catalogId === "certified-demo") {
      return HttpResponse.json([
        selling,
        {
          device_id: "c1a55000-0c1a-4000-8000-000000000003",
          public_label: "agx-large c1a55000",
          class_id: "agx-large",
          certified: true,
          online: false,
          sell_state: "n/a",
        },
      ]);
    }
    return HttpResponse.json([]);
  }),
  http.get(`${GW_BASE}/api/v1/hypermesh/renter/catalog`, () =>
    HttpResponse.json([
      {
        id: "llama-3.1-8b-q4",
        artifact_name: "Llama 3.1 8B Instruct Q4_K_M",
        class_id: "agx-large",
        certified: false,
        per_1k_token_cents: 15,
        loaded_hour_min_cents: 1234,
        certified_hosts: [],
      },
      {
        id: "certified-demo",
        artifact_name: "Certified demo",
        class_id: "agx-large",
        certified: true,
        per_1k_token_cents: 20,
        loaded_hour_min_cents: 567,
        certified_hosts: [],
      },
    ])
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/catalog`, () =>
    HttpResponse.json([
      {
        id: "llama-3.1-8b-q4",
        artifact_name: "Llama 3.1 8B Instruct Q4_K_M",
        class_id: "agx-large",
        certified: false,
        per_1k_token_cents: 15,
        loaded_hour_min_cents: 1234,
      },
      {
        id: "certified-demo",
        artifact_name: "Certified demo",
        class_id: "agx-large",
        certified: true,
        per_1k_token_cents: 20,
        loaded_hour_min_cents: 567,
      },
    ])
  ),
  http.get(new RegExp(`${GW_BASE}/api/v1/hypermesh/(classes|host-org/classes)$`), () =>
    HttpResponse.json([
      {
        id: "agx-large",
        vendor: "NVIDIA",
        sku: "AGX Orin 64GB",
        module: "AGX Orin 64GB",
        hourly_rate_cents: 800,
        public_sku: true,
      },
      {
        id: "nx-volume",
        vendor: "Seeed",
        sku: "Super J4012",
        module: "Orin NX 16GB",
        hourly_rate_cents: 200,
        public_sku: true,
      },
    ])
  ),
  http.post(`${GW_BASE}/api/v1/hypermesh/devices`, async ({ request }) => {
    const body = (await request.json()) as {
      class_id?: string;
      host_org_id?: string;
      serial?: string;
    };
    return HttpResponse.json(
      {
        id: "a6400000-0640-4000-8000-000000000099",
        tenant_id: "00000000-0000-0000-0000-000000000001",
        class_id: body.class_id ?? "agx-large",
        host_org_id: body.host_org_id ?? "f1be0000-1ab5-4000-8000-000000000001",
        serial: body.serial ?? "NEW-BOX",
        path_b_state: "never-run",
        sell_state: "n/a",
        enrolled: false,
        last_heartbeat_at: null,
        last_path_b_at: null,
        issued_enroll_token: "enroll-once-token",
      },
      { status: 201 }
    );
  }),
  http.get(`${GW_BASE}/api/v1/hypermesh/payouts`, () =>
    HttpResponse.json([
      {
        lease_id: "1ea5e000-0000-4000-8000-000000000001",
        kind: "p2_loaded_model",
        status: "pending",
        gross_cents: 2500,
        net_cents: 1800,
        net_usdc_atoms: 18000000,
        host_paid: false,
      },
    ])
  ),
  http.get(`${GW_BASE}/api/v1/hypermesh/scorecards`, () => HttpResponse.json([])),
  http.post(`${GW_BASE}/api/v1/hypermesh/jobs`, async () =>
    HttpResponse.json(
      {
        id: "b0b00000-0000-4000-8000-000000000001",
        kind: "sell_pause",
      },
      { status: 201 }
    )
  ),
  http.post(
    `${GW_BASE}/api/v1/hypermesh/devices/:device_id/enroll-token`,
    () =>
      HttpResponse.json({
        enroll_token: "enroll-once-token",
        role: "host",
      })
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/meta`, () =>
    HttpResponse.json({
      role: "global",
      writer: "market",
      parent: false,
    })
  ),
  http.post(
    `${GW_BASE}/api/v1/hypermesh/leases/:lease_id/renew`,
    async ({ params, request }) => {
      const body = (await request.json()) as { reserved_hours?: number };
      return HttpResponse.json({
        id: String(params.lease_id),
        kind: "p2_loaded_model",
        status: "active",
        catalog_id: "llama-3.1-8b-q4",
        class_id: "agx-large",
        gross_cents: 1200,
        usage: { token_count: 0, loaded_hours: 0 },
        created_at: "2020-01-02T00:00:00Z",
        reserved_hours: body.reserved_hours ?? 1,
      });
    }
  ),
  http.post(`${GW_BASE}/api/v1/hypermesh/leases/:lease_id/complete`, ({ params }) =>
    HttpResponse.json({
      id: String(params.lease_id),
      kind: "p2_loaded_model",
      status: "ended",
      catalog_id: "llama-3.1-8b-q4",
      class_id: "agx-large",
      gross_cents: 1200,
      usage: { token_count: 0, loaded_hours: 0 },
      created_at: "2020-01-02T00:00:00Z",
    })
  ),
  http.post(`${GW_BASE}/api/v1/hypermesh/devices/:device_id/deenroll`, ({ params }) =>
    HttpResponse.json({
      id: String(params.device_id),
      enrolled: false,
    })
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/connections`, () =>
    HttpResponse.json([
      {
        id: "b6400000-0640-4000-8000-000000000001",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        kind: "host",
        purpose: "lease",
        device_id: "a6400000-0640-4000-8000-000000000001",
        endpoint: null,
        credential_ref: null,
        lease_id: null,
        status: "ready",
        created_at: "2026-09-20T17:00:00Z",
      },
      {
        id: "b6400000-0640-4000-8000-000000000002",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        kind: "host",
        purpose: "auditor",
        device_id: "a6400000-0640-4000-8000-000000000001",
        endpoint: null,
        credential_ref: null,
        lease_id: null,
        status: "ready",
        created_at: "2026-09-20T17:01:00Z",
      },
      {
        id: "b6400000-0640-4000-8000-000000000003",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        kind: "provider",
        purpose: "auditor",
        device_id: null,
        endpoint: "https://provider.example/v1",
        credential_ref: "hashed-only",
        lease_id: null,
        status: "ready",
        created_at: "2026-09-20T17:02:00Z",
      },
    ])
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/connections`, async ({ request }) => {
    const body = (await request.json()) as {
      kind?: string;
      purpose?: string;
      device_id?: string;
      endpoint?: string;
    };
    return HttpResponse.json(
      {
        id: "b6400000-0640-4000-8000-000000000099",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        kind: body.kind ?? "host",
        purpose: body.purpose ?? "lease",
        device_id: body.device_id ?? null,
        endpoint: body.endpoint ?? null,
        credential_ref: null,
        lease_id: null,
        status: "ready",
        created_at: "2026-09-20T18:00:00Z",
      },
      { status: 201 }
    );
  }),
  http.post(`${GW_BASE}/api/v1/aiuditor/connections/:id/assign`, ({ params }) =>
    HttpResponse.json({
      id: params.id,
      tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      kind: "host",
      purpose: "lease",
      device_id: "a6400000-0640-4000-8000-000000000001",
      endpoint: null,
      credential_ref: null,
      lease_id: "1ea5e000-0000-4000-8000-000000000001",
      status: "ready",
      created_at: "2026-09-20T17:00:00Z",
    })
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/connections/:id/ticket`, ({ params }) =>
    HttpResponse.json(
      {
        connection_id: params.id,
        lease_id: "1ea5e000-0000-4000-8000-0000000000aa",
        purpose: "ir",
        device_id: "a6400000-0640-4000-8000-000000000001",
        exp: "2026-09-21T17:00:00Z",
      },
      { status: 201 }
    )
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/violations`, () =>
    HttpResponse.json([
      {
        id: "c6400000-0640-4000-8000-000000000001",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        contract_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
        lease_id: null,
        kind: "term",
        action: "refund",
        reason: "until passed",
        created_at: "2026-09-20T18:00:00Z",
      },
    ])
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/contracts/:id/violations`, ({ params }) =>
    HttpResponse.json(
      {
        id: "c6400000-0640-4000-8000-000000000099",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        contract_id: params.id,
        lease_id: null,
        kind: "abuse",
        action: "stop",
        reason: "filed from desk",
        created_at: "2026-09-20T18:30:00Z",
      },
      { status: 201 }
    )
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/approvals`, () =>
    HttpResponse.json([
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        lease_id: "1ea5e000-0000-4000-8000-000000000001",
        connection_id: null,
        purpose: "renter",
        who: "renter@example.com",
        why: "completion",
        prompt_class: "incident_triage",
        status: "held",
        decision: null,
        resolved_by: null,
        created_at: "2026-09-20T17:00:00Z",
        expires_at: "2026-09-20T17:15:00Z",
        resolved_at: null,
      },
    ])
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/policies`, () =>
    HttpResponse.json([
      {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        purpose: "renter",
        prompt_class: null,
        connection_id: null,
        disposition: "hold",
        created_at: "2026-09-20T17:00:00Z",
      },
    ])
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/policies`, async ({ request }) => {
    const body = (await request.json()) as {
      purpose?: string;
      disposition?: string;
      prompt_class?: string;
    };
    return HttpResponse.json(
      {
        id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        purpose: body.purpose ?? "renter",
        prompt_class: body.prompt_class ?? null,
        connection_id: null,
        disposition: body.disposition ?? "hold",
        created_at: "2026-09-20T17:10:00Z",
      },
      { status: 201 }
    );
  }),
  http.delete(`${GW_BASE}/api/v1/aiuditor/policies/:id`, () =>
    new HttpResponse(null, { status: 204 })
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/export`, () =>
    HttpResponse.json({
      tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      exported_at: "2026-09-20T18:00:00Z",
      contracts: [
        {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
          parties: [
            { role: "renter", subject: "renter@example.com" },
            { role: "host", subject: "agx-host" },
          ],
          meters: ["wall_time", "capacity_block"],
          rail: "stripe",
          until: "2026-12-01T00:00:00Z",
          status: "draft",
        },
      ],
      violations: [],
      approvals: [{ who: "renter-key", why: "completion", status: "held" }],
    })
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/contracts`, () =>
    HttpResponse.json([
      {
        id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        parties: [
          { role: "renter", subject: "renter@example.com" },
          { role: "host", subject: "agx-host" },
        ],
        meters: ["wall_time", "capacity_block"],
        rail: "stripe",
        until: "2026-12-01T00:00:00Z",
        dispute_tip: null,
        connection_id: null,
        lease_id: null,
        status: "draft",
        signed_by: null,
        created_at: "2026-09-20T17:00:00Z",
        signed_at: null,
      },
    ])
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/contracts`, async ({ request }) => {
    const body = (await request.json()) as {
      parties?: { role: string; subject: string }[];
      until?: string;
    };
    return HttpResponse.json(
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        parties: body.parties ?? [],
        meters: ["wall_time", "capacity_block"],
        rail: "stripe",
        until: body.until ?? "2026-12-01T00:00:00Z",
        dispute_tip: null,
        connection_id: null,
        lease_id: null,
        status: "draft",
        signed_by: null,
        created_at: "2026-09-20T17:20:00Z",
        signed_at: null,
      },
      { status: 201 }
    );
  }),
  http.post(`${GW_BASE}/api/v1/aiuditor/contracts/:id/evaluate`, ({ params }) =>
    HttpResponse.json([
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        contract_id: params.id,
        lease_id: null,
        kind: "term",
        action: "refund",
        reason: null,
        created_at: "2026-09-20T18:00:00Z",
      },
    ])
  ),
  http.get(`${GW_BASE}/api/v1/aiuditor/catalog`, () =>
    HttpResponse.json([
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccc01",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        title: "AGX reserved box",
        backend: "hypermesh_class",
        class_id: "agx-large",
        catalog_id: null,
        connection_id: null,
        meters: ["wall_time", "capacity_block"],
        created_at: "2026-09-20T18:00:00Z",
      },
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccc02",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        title: "Llama 8B",
        backend: "hypermesh_catalog",
        class_id: null,
        catalog_id: "llama-3.1-8b-q4",
        connection_id: null,
        meters: ["wall_time", "capacity_block"],
        created_at: "2026-09-20T18:01:00Z",
      },
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccc03",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        title: "Hosted chat",
        backend: "provider",
        class_id: null,
        catalog_id: null,
        connection_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        meters: ["token_digest_count"],
        created_at: "2026-09-20T18:02:00Z",
      },
    ])
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/catalog`, async ({ request }) => {
    const body = (await request.json()) as {
      title?: string;
      backend?: string;
      class_id?: string;
    };
    return HttpResponse.json(
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccc99",
        tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        title: body.title ?? "New service",
        backend: body.backend ?? "hypermesh_class",
        class_id: body.class_id ?? "agx-large",
        catalog_id: null,
        connection_id: null,
        meters: ["wall_time", "capacity_block"],
        created_at: "2026-09-20T18:10:00Z",
      },
      { status: 201 }
    );
  }),
  http.post(`${GW_BASE}/api/v1/aiuditor/catalog/:id/allocate`, ({ params }) =>
    HttpResponse.json(
      {
        service_id: params.id,
        connection_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        backend: "provider",
        lease_id: null,
        purpose: "lease",
        exp: "2026-10-20T00:00:00Z",
        contract: {
          id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
          parties: [
            { role: "renter", subject: "acme-renter" },
            { role: "host", subject: "https://llm.example/v1" },
          ],
          meters: ["token_digest_count"],
          rail: "stripe",
          until: "2026-10-20T00:00:00Z",
          dispute_tip: null,
          connection_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          lease_id: null,
          status: "signed",
          signed_by: "operator@example.com",
          created_at: "2026-09-20T18:20:00Z",
          signed_at: "2026-09-20T18:20:00Z",
        },
      },
      { status: 201 }
    )
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/contracts/:id/sign`, ({ params }) =>
    HttpResponse.json({
      id: params.id,
      tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      parties: [
        { role: "renter", subject: "renter@example.com" },
        { role: "host", subject: "agx-host" },
      ],
      meters: ["wall_time", "capacity_block"],
      rail: "stripe",
      until: "2026-12-01T00:00:00Z",
      dispute_tip: null,
      connection_id: null,
      lease_id: null,
      status: "signed",
      signed_by: "11111111-1111-1111-1111-111111111111",
      created_at: "2026-09-20T17:00:00Z",
      signed_at: "2026-09-20T17:25:00Z",
    })
  ),
  http.post(`${GW_BASE}/api/v1/aiuditor/approvals/:id/resolve`, async ({ request, params }) => {
    const body = (await request.json()) as { decision?: string };
    return HttpResponse.json({
      id: params.id,
      tenant_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      lease_id: "1ea5e000-0000-4000-8000-000000000001",
      connection_id: null,
      purpose: "renter",
      who: "renter@example.com",
      why: "completion",
      prompt_class: "incident_triage",
      status: body.decision === "deny" ? "denied" : "allowed",
      decision: body.decision ?? "deny",
      resolved_by: "11111111-1111-1111-1111-111111111111",
      created_at: "2026-09-20T17:00:00Z",
      expires_at: "2026-09-20T17:15:00Z",
      resolved_at: "2026-09-20T17:05:00Z",
    });
  }),
  http.get(`${ROUTER_BASE}/v1/ir/receipts`, () =>
    HttpResponse.json({
      receipts: [
        {
          receipt_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          who: "alice@example.com",
          why: "ir",
          what_left: "completion",
          class: "incident_triage",
          decision: "allow",
          time: "2026-09-02T16:00:00Z",
          lease_id: "1ea5e000-0000-4000-8000-000000000001",
        },
        {
          receipt_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          who: "alice@example.com",
          why: "ir",
          what_left: "none",
          class: "out_of_scope",
          decision: "hold",
          time: "2026-09-02T16:05:00Z",
        },
      ],
    })
  ),
];
