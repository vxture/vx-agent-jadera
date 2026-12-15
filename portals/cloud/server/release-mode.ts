type Environment = Record<string, string | undefined>;

export function releaseMode(env: Environment = process.env) {
 const mode = env.JADERA_CLOUD_RELEASE_MODE;
 if (mode === undefined || mode === 'active') return 'active';
 return mode === 'read-only' ? 'read-only' : 'invalid';
}

export function businessWritesAllowed(env: Environment = process.env) {
 return releaseMode(env) === 'active';
}
