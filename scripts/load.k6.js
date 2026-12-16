/**
 * The load scenarios of docs/#5/spec.md for k6 (run by scripts/load.mjs in its container). One run
 * is one scenario at a constant arrival rate: a warm-up, then the measured phase.
 *
 * Environment: BASE_URL, EMAIL, PASSWORD, SCENARIO (L1 to L6 or MIX), RATE (requests a second),
 * WARMUP and DURATION (seconds), RUN (keeps the idempotency keys of runs apart).
 */
import { check, fail } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

/** A 4xx means that the script asks for something the API refuses: not a number about speed. */
const refused = new Counter('refused');

const { BASE_URL, EMAIL, PASSWORD, SCENARIO, RUN } = __ENV;
const rate = Number(__ENV.RATE);
const warmup = Number(__ENV.WARMUP);
const duration = Number(__ENV.DURATION);

/** MIX is L1 30 %, L2 30 %, L3 15 %, L4 5 %, L5 15 %, L6 5 %: these twenty, over and over. */
const MIX = 'L1 L2 L1 L5 L2 L3 L1 L2 L1 L5 L2 L3 L1 L2 L4 L1 L5 L2 L3 L6'.split(' ');

const phase = (name, seconds, startTime) => ({
    executor: 'constant-arrival-rate',
    rate,
    timeUnit: '1s',
    duration: `${seconds}s`,
    startTime: `${startTime}s`,
    preAllocatedVUs: Math.max(10, rate),
    maxVUs: Math.max(50, rate * 10),
    tags: { phase: name },
});

export const options = {
    scenarios: {
        warmup: phase('warmup', warmup, 0),
        measure: phase('measure', duration, warmup),
    },
    // A threshold on a tag is what makes k6 keep the numbers of the measured phase apart.
    thresholds: {
        'http_req_duration{phase:measure}': ['max>=0'],
        'http_req_failed{phase:measure}': ['rate>=0'],
        'http_reqs{phase:measure}': ['count>=0'],
        'dropped_iterations{phase:measure}': ['count>=0'],
        refused: ['count>=0'],
    },
    summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
};

const json = (token) => ({
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
});

export function setup() {
    const login = http.post(
        `${BASE_URL}/auth/login`,
        JSON.stringify({ email: EMAIL, password: PASSWORD }),
        { headers: { 'content-type': 'application/json' } },
    );
    if (login.status !== 200) {
        fail(`login answered ${login.status}`);
    }
    const token = login.json('accessToken');
    const accounts = http.get(`${BASE_URL}/accounts`, json(token)).json('items');
    const categories = http.get(`${BASE_URL}/categories?limit=100`, json(token)).json('items');
    return {
        token,
        accounts: accounts.map((account) => account.id),
        expenses: categories.filter((one) => one.kind === 'expense').map((one) => one.id),
    };
}

/** The cursor of the last page that this virtual user read, for every account and for all. */
const cursors = {};

const pick = (list, index) => list[index % list.length];

function write(token, path, body, index) {
    const params = json(token);
    params.headers['idempotency-key'] = `${RUN}-${path}-${exec.scenario.name}-${index}`;
    return http.post(`${BASE_URL}${path}`, JSON.stringify(body), params);
}

const scenarios = {
    L1: ({ token }) => http.get(`${BASE_URL}/accounts`, json(token)),
    L2: ({ token, accounts }, index) => {
        const account = index % 2 === 0 ? '' : pick(accounts, (index - 1) / 2);
        const query = [
            account && `accountId=${account}`,
            cursors[account] && `cursor=${cursors[account]}`,
        ].filter(Boolean);
        const response = http.get(
            `${BASE_URL}/transactions${query.length ? `?${query.join('&')}` : ''}`,
            json(token),
        );
        cursors[account] = response.status === 200 ? response.json('nextCursor') : null;
        return response;
    },
    L3: ({ token, accounts, expenses }, index) =>
        write(
            token,
            '/transactions',
            {
                accountId: pick(accounts, index),
                categoryId: pick(expenses, index),
                amountMinor: String(100 + (index % 50_000)),
                occurredAt: '2025-06-15T12:00:00.000Z',
            },
            index,
        ),
    L4: ({ token, accounts }, index) =>
        write(
            token,
            '/transfers',
            {
                fromAccountId: pick(accounts, index),
                toAccountId: pick(accounts, index + 1),
                amountMinor: String(100 + (index % 50_000)),
                occurredAt: '2025-06-15T12:00:00.000Z',
            },
            index,
        ),
    L5: ({ token }, index) => {
        const month = `${2021 + (index % 5)}-${String(1 + (index % 12)).padStart(2, '0')}`;
        return http.get(`${BASE_URL}/budgets/${month}`, json(token));
    },
    L6: ({ token, accounts }, index) => {
        const year = 2021 + (index % 5);
        return http.get(
            `${BASE_URL}/statements?accountId=${pick(accounts, index)}&from=${year}-01-01T00:00:00.000Z&to=${year + 1}-01-01T00:00:00.000Z`,
            json(token),
        );
    },
};

export default function (data) {
    const index = exec.scenario.iterationInTest;
    const name = SCENARIO === 'MIX' ? MIX[index % MIX.length] : SCENARIO;
    const response = scenarios[name](data, index);
    if (response.status >= 400 && response.status < 500) {
        refused.add(1);
    }
    check(response, { 'status is 2xx': (r) => r.status >= 200 && r.status < 300 });
}

export function handleSummary(data) {
    const values = (name) => data.metrics[`${name}{phase:measure}`]?.values ?? {};
    const time = values('http_req_duration');
    return {
        stdout: JSON.stringify({
            p50: time.med,
            p95: time['p(95)'],
            p99: time['p(99)'],
            max: time.max,
            requests: values('http_reqs').count ?? 0,
            errors: values('http_req_failed').rate ?? 0,
            dropped: values('dropped_iterations').count ?? 0,
            refused: data.metrics.refused?.values.count ?? 0,
        }),
    };
}
