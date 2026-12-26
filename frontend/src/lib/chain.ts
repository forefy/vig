// The chain's own words for the things vig draws, chosen by the target's
// adapter. Solana is adapter one and its words are the defaults.
export type Adapter = 'solana' | 'ethereum' | (string & {}) | undefined

export type ChainWords = {
  evm: boolean
  web: boolean
  repo: boolean
  trace: boolean
  cloud: boolean
  program: string
  programs: string
  instruction: string
  instructions: string
  // What hangs under a place: an account, a parameter, a sink reached.
  account: string
  accounts: string
  height: string
  signer: string
  signers: string
  calls: string
  hash: string
  idl: string
  stageVerified: string
  recorded: string
  drift: string
  exploitable: Record<string, string>
  // What kind of harm a finding is, independent of who reaches it.
  class: Record<string, string>
  // The three items around a finding's steps. An audit reproduces a flaw:
  // how the code is used, what it should guarantee, what breaks. A trace
  // reports a discovery: what the reader knew, what is new, what it opens.
  chain: { use: string; expected: string; impact: string; fix: string }
}

export function chainWords(adapter: Adapter): ChainWords {
  const evm = adapter === 'ethereum'
  // A web target has no chain: its places are hosts and routes, and the
  // facets of a report fold its findings by those.
  const web = adapter === 'webapp'
  // A plain repository has neither: its places are packages and functions.
  const repo = adapter === 'repo'
  // A trace follows an incident on public chains: its places are explorer
  // pages, and its findings are discoveries, not flaws.
  const trace = adapter === 'trace'
  // A cloud's places are resources in accounts, read under a grant.
  const cloud = adapter === 'cloud'
  return {
    evm,
    web,
    repo,
    trace,
    cloud,
    chain: trace ? { use: 'already known', expected: 'what is new', impact: 'what it opens', fix: 'recommendation' } : { use: 'normal use', expected: 'expected', impact: 'impact', fix: 'fix' },
    program: cloud ? 'account' : trace ? 'subject' : web ? 'host' : evm ? 'contract' : repo ? 'package' : 'program',
    programs: cloud ? 'accounts' : trace ? 'subjects' : web ? 'hosts' : evm ? 'contracts' : repo ? 'packages' : 'programs',
    instruction: cloud ? 'resource' : web ? 'route' : evm || repo ? 'function' : 'instruction',
    instructions: cloud ? 'resources' : web ? 'routes' : evm || repo ? 'functions' : 'instructions',
    account: web ? 'parameter' : repo ? 'sink' : 'account',
    accounts: web ? 'parameters' : repo ? 'sinks' : 'accounts',
    height: evm ? 'block' : 'slot',
    signer: evm ? 'sender' : 'signer',
    signers: evm ? 'senders' : 'signers',
    calls: evm ? 'calls out' : 'cpi',
    hash: evm ? 'keccak' : 'sha256',
    idl: evm ? 'ABI' : 'IDL',
    stageVerified: cloud ? 'Access verified' : evm ? 'Contracts verified' : 'Programs verified',
    recorded: evm ? 'contracts recorded' : 'programs recorded',
    drift: evm ? 'contract changed' : 'program changed',
    // Who can reach a finding, least to most privileged, in the words of
    // the target: a site has sessions and keys where a chain has signers.
    exploitable: {
      anyone: web ? 'anyone, no account' : 'anyone',
      any_user: web ? 'any signed-in user' : 'any user',
      // One actor per tag. A repository's insiders are two actors of their
      // own, whoever can land code and whoever runs the build; any other
      // insider standing reads as an insider, a site's as a backend one.
      internal: web ? 'backend insider' : 'insider',
      contributor: 'code contributor',
      pipeline: repo ? 'CI action' : 'CI pipeline',
      any_signer: cloud ? 'any identity' : web ? 'any session' : evm ? 'any account' : 'any signer',
      account_owner: web || cloud ? 'account member' : evm ? 'position owner' : 'account owner',
      api_key: 'API key holder',
      internal_network: 'internal network',
      admin: web ? 'account admin' : 'admin',
      upgrade_authority: cloud ? 'organization admin' : web ? 'platform operator' : evm ? 'upgrade admin' : 'upgrade authority',
      other_program: web || cloud ? 'another service' : evm ? 'other contract' : 'other program',
      none: 'no one',
    },
    class: {
      privesc: 'privilege escalation',
      availability: 'availability',
      integrity: 'integrity',
      delivery: 'delivery',
      disclosure: 'disclosure',
      unset: 'unset',
    },
  }
}

// What a source scan counted, in the chain's words: the keys of the
// summary that mean something on that chain, in display order.
export function sourceSummaryWords(adapter: Adapter): { key: string; word: string; tone?: 'warn' | 'bad' }[] {
  if (adapter === 'ethereum') {
    return [
      { key: 'programs', word: 'contracts' },
      { key: 'instructions', word: 'functions' },
      { key: 'raw', word: 'unchecked', tone: 'warn' },
      { key: 'cpi', word: 'calls out' },
      { key: 'signed_cpi', word: 'delegatecalls', tone: 'warn' },
      { key: 'token', word: 'transfers' },
      { key: 'unsafe', word: 'assembly', tone: 'bad' },
    ]
  }
  return [
    { key: 'programs', word: 'programs' },
    { key: 'instructions', word: 'instructions' },
    { key: 'accounts', word: 'accounts' },
    { key: 'raw', word: 'raw', tone: 'warn' },
    { key: 'cpi', word: 'cpi' },
    { key: 'signed_cpi', word: 'signed', tone: 'warn' },
    { key: 'pda', word: 'pda' },
    { key: 'token', word: 'token ops' },
    { key: 'unsafe', word: 'unsafe', tone: 'bad' },
  ]
}
