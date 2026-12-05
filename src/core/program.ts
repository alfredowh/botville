// Runs the G1's skill programs (measure/g1/programs/*.py, code as policy) in the browser: a small
// interpreter for the Python subset those programs use, so the same file that is measured in
// Python MuJoCo drives the live physics. Pure: the robot API is passed in, and calls that take
// time are generators, so the caller steps physics between them.
//
// Supported: assignments (also `a, b = ...`), expression statements, if / elif / else blocks,
// numbers, strings, True / False / None, lists, tuples, subscripts, calls with keyword arguments,
// unary - and not, + - * /, comparisons, and / or, `math.<name>`, comments. Anything else
// (imports, loops, def, attributes other than math) is a syntax error.

export type Value = number | string | boolean | null | Value[] | { [k: string]: Value } | ApiFn;

/** A robot API function. Returns a value, or a generator that yields while physics runs. */
export type ApiFn = (
  args: Value[],
  kwargs: Record<string, Value>,
) => Value | Generator<void, Value>;

type Expr =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "const"; v: boolean | null }
  | { k: "name"; id: string }
  | { k: "list"; items: Expr[] }
  | { k: "sub"; obj: Expr; index: Expr }
  | { k: "attr"; obj: Expr; name: string }
  | { k: "call"; fn: Expr; args: Expr[]; kwargs: [string, Expr][] }
  | { k: "un"; op: "-" | "not"; e: Expr }
  | { k: "bin"; op: string; a: Expr; b: Expr };

export type Stmt =
  | { k: "assign"; line: number; targets: string[]; value: Expr }
  | { k: "expr"; line: number; value: Expr }
  | { k: "if"; line: number; branches: { cond: Expr | null; body: Stmt[] }[] };

export class ProgramError extends Error {
  constructor(
    msg: string,
    readonly line: number,
  ) {
    super(`line ${line}: ${msg}`);
  }
}

// ------------------------------------------------------------------ tokenizer

type Tok =
  | { t: "name"; v: string; line: number }
  | { t: "num"; v: number; line: number }
  | { t: "str"; v: string; line: number }
  | { t: "op"; v: string; line: number }
  | { t: "nl" | "indent" | "dedent" | "end"; line: number };

const OPS = [
  "<=",
  ">=",
  "==",
  "!=",
  "(",
  ")",
  "[",
  "]",
  ",",
  "=",
  ":",
  "+",
  "-",
  "*",
  "/",
  "<",
  ">",
  ".",
];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const indents = [0];
  let depth = 0; // bracket depth: newlines inside brackets join lines
  const lines = src.split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    const line = li + 1;
    const text = lines[li] ?? "";
    let i = 0;
    if (depth === 0) {
      const ind = text.match(/^[ \t]*/)?.[0] ?? "";
      const rest = text.slice(ind.length);
      if (rest === "" || rest.startsWith("#")) continue;
      if (ind.includes("\t")) throw new ProgramError("use spaces for indentation", line);
      const top = indents[indents.length - 1] ?? 0;
      if (ind.length > top) {
        indents.push(ind.length);
        out.push({ t: "indent", line });
      }
      while (ind.length < (indents[indents.length - 1] ?? 0)) {
        indents.pop();
        out.push({ t: "dedent", line });
      }
      if (ind.length !== (indents[indents.length - 1] ?? 0))
        throw new ProgramError("indentation does not match an outer block", line);
      i = ind.length;
    }
    while (i < text.length) {
      const c = text[i] ?? "";
      if (c === " " || c === "\t") {
        i++;
      } else if (c === "#") {
        break;
      } else if (/[A-Za-z_]/.test(c)) {
        const m = text.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/)?.[0] ?? c;
        out.push({ t: "name", v: m, line });
        i += m.length;
      } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(text[i + 1] ?? ""))) {
        const m = text.slice(i).match(/^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/)?.[0] ?? c;
        out.push({ t: "num", v: Number(m), line });
        i += m.length;
      } else if (c === '"' || c === "'") {
        const end = text.indexOf(c, i + 1);
        if (end < 0) throw new ProgramError("unterminated string", line);
        out.push({ t: "str", v: text.slice(i + 1, end), line });
        i = end + 1;
      } else {
        const op = OPS.find((o) => text.startsWith(o, i));
        if (!op) throw new ProgramError(`unexpected '${c}'`, line);
        if (op === "(" || op === "[") depth++;
        if (op === ")" || op === "]") depth = Math.max(0, depth - 1);
        out.push({ t: "op", v: op, line });
        i += op.length;
      }
    }
    if (depth === 0) out.push({ t: "nl", line });
  }
  const last = lines.length;
  while (indents.length > 1) {
    indents.pop();
    out.push({ t: "dedent", line: last });
  }
  out.push({ t: "end", line: last });
  return out;
}

// ------------------------------------------------------------------ parser

const KEYWORDS = new Set(["if", "elif", "else", "not", "and", "or", "True", "False", "None"]);
const FORBIDDEN = new Set([
  "import",
  "from",
  "while",
  "for",
  "def",
  "class",
  "lambda",
  "with",
  "global",
  "nonlocal",
  "eval",
  "exec",
  "open",
  "return",
  "yield",
  "try",
]);

class Parser {
  private i = 0;
  constructor(private readonly toks: Tok[]) {}

  private peek(): Tok {
    return this.toks[this.i] ?? { t: "end", line: 0 };
  }
  private next(): Tok {
    const t = this.peek();
    this.i++;
    return t;
  }
  private isOp(v: string): boolean {
    const t = this.peek();
    return t.t === "op" && t.v === v;
  }
  private isName(v: string): boolean {
    const t = this.peek();
    return t.t === "name" && t.v === v;
  }
  private expectOp(v: string): void {
    const t = this.next();
    if (t.t !== "op" || t.v !== v) throw new ProgramError(`expected '${v}'`, t.line);
  }
  private expect(kind: "nl" | "indent"): void {
    const t = this.next();
    if (t.t !== kind)
      throw new ProgramError(
        kind === "nl" ? "expected end of line" : "expected an indented block",
        t.line,
      );
  }

  program(): Stmt[] {
    const body: Stmt[] = [];
    while (this.peek().t !== "end") body.push(this.statement());
    return body;
  }

  private block(): Stmt[] {
    this.expectOp(":");
    this.expect("nl");
    this.expect("indent");
    const body: Stmt[] = [];
    while (this.peek().t !== "dedent" && this.peek().t !== "end") body.push(this.statement());
    if (this.peek().t === "dedent") this.next();
    return body;
  }

  private statement(): Stmt {
    const t = this.peek();
    if (t.t === "name" && FORBIDDEN.has(t.v))
      throw new ProgramError(`'${t.v}' is not allowed in a skill program`, t.line);
    if (t.t === "name" && t.v === "if") {
      this.next();
      const branches: { cond: Expr | null; body: Stmt[] }[] = [
        { cond: this.expr(), body: this.block() },
      ];
      while (this.isName("elif")) {
        this.next();
        branches.push({ cond: this.expr(), body: this.block() });
      }
      if (this.isName("else")) {
        this.next();
        branches.push({ cond: null, body: this.block() });
      }
      return { k: "if", line: t.line, branches };
    }
    // assignment: name (, name)* = expr
    const save = this.i;
    const targets: string[] = [];
    while (this.peek().t === "name" && !KEYWORDS.has((this.peek() as { v: string }).v)) {
      targets.push((this.next() as { v: string }).v);
      if (this.isOp(",")) this.next();
      else break;
    }
    if (targets.length > 0 && this.isOp("=")) {
      this.next();
      const value = this.tupleExpr();
      this.expect("nl");
      return { k: "assign", line: t.line, targets, value };
    }
    this.i = save;
    const value = this.expr();
    this.expect("nl");
    return { k: "expr", line: t.line, value };
  }

  /** right-hand side of an assignment: `a, b` builds a list */
  private tupleExpr(): Expr {
    const first = this.expr();
    if (!this.isOp(",")) return first;
    const items = [first];
    while (this.isOp(",")) {
      this.next();
      items.push(this.expr());
    }
    return { k: "list", items };
  }

  private expr(): Expr {
    return this.or();
  }
  private or(): Expr {
    let a = this.and();
    while (this.isName("or")) {
      this.next();
      a = { k: "bin", op: "or", a, b: this.and() };
    }
    return a;
  }
  private and(): Expr {
    let a = this.not();
    while (this.isName("and")) {
      this.next();
      a = { k: "bin", op: "and", a, b: this.not() };
    }
    return a;
  }
  private not(): Expr {
    if (this.isName("not")) {
      this.next();
      return { k: "un", op: "not", e: this.not() };
    }
    return this.compare();
  }
  private compare(): Expr {
    const a = this.sum();
    const t = this.peek();
    if (t.t === "op" && ["<", ">", "<=", ">=", "==", "!="].includes(t.v)) {
      this.next();
      return { k: "bin", op: t.v, a, b: this.sum() };
    }
    return a;
  }
  private sum(): Expr {
    let a = this.term();
    for (;;) {
      const t = this.peek();
      if (t.t === "op" && (t.v === "+" || t.v === "-")) {
        this.next();
        a = { k: "bin", op: t.v, a, b: this.term() };
      } else return a;
    }
  }
  private term(): Expr {
    let a = this.unary();
    for (;;) {
      const t = this.peek();
      if (t.t === "op" && (t.v === "*" || t.v === "/")) {
        this.next();
        a = { k: "bin", op: t.v, a, b: this.unary() };
      } else return a;
    }
  }
  private unary(): Expr {
    if (this.isOp("-")) {
      this.next();
      return { k: "un", op: "-", e: this.unary() };
    }
    if (this.isOp("+")) {
      this.next();
      return this.unary();
    }
    return this.postfix();
  }
  private postfix(): Expr {
    let e = this.atom();
    for (;;) {
      if (this.isOp("(")) {
        this.next();
        const args: Expr[] = [];
        const kwargs: [string, Expr][] = [];
        while (!this.isOp(")")) {
          const t = this.peek();
          const n = this.toks[this.i + 1];
          if (t.t === "name" && n?.t === "op" && n.v === "=") {
            this.i += 2;
            kwargs.push([t.v, this.expr()]);
          } else {
            if (kwargs.length) throw new ProgramError("positional argument after keyword", t.line);
            args.push(this.expr());
          }
          if (this.isOp(",")) this.next();
          else break;
        }
        this.expectOp(")");
        e = { k: "call", fn: e, args, kwargs };
      } else if (this.isOp("[")) {
        this.next();
        const index = this.expr();
        this.expectOp("]");
        e = { k: "sub", obj: e, index };
      } else if (this.isOp(".")) {
        const t = this.next();
        const n = this.next();
        if (n.t !== "name") throw new ProgramError("expected a name after '.'", t.line);
        e = { k: "attr", obj: e, name: n.v };
      } else return e;
    }
  }
  private atom(): Expr {
    const t = this.next();
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "str") return { k: "str", v: t.v };
    if (t.t === "name") {
      if (t.v === "True") return { k: "const", v: true };
      if (t.v === "False") return { k: "const", v: false };
      if (t.v === "None") return { k: "const", v: null };
      if (KEYWORDS.has(t.v) || FORBIDDEN.has(t.v))
        throw new ProgramError(`unexpected '${t.v}'`, t.line);
      return { k: "name", id: t.v };
    }
    if (t.t === "op" && t.v === "(") {
      const e = this.tupleExpr();
      this.expectOp(")");
      return e;
    }
    if (t.t === "op" && t.v === "[") {
      const items: Expr[] = [];
      while (!this.isOp("]")) {
        items.push(this.expr());
        if (this.isOp(",")) this.next();
        else break;
      }
      this.expectOp("]");
      return { k: "list", items };
    }
    throw new ProgramError("unexpected end of expression", t.line);
  }
}

/** Parse a program; throws ProgramError with the line on unsupported syntax. */
export function parseProgram(src: string): Stmt[] {
  return new Parser(tokenize(src)).program();
}

// ------------------------------------------------------------------ interpreter

const MATH: Record<string, Value> = {
  pi: Math.PI,
  sqrt: ([x]) => Math.sqrt(num(x, 0)),
  sin: ([x]) => Math.sin(num(x, 0)),
  cos: ([x]) => Math.cos(num(x, 0)),
  atan2: ([y, x]) => Math.atan2(num(y, 0), num(x, 0)),
  hypot: (a) => Math.hypot(...a.map((v) => num(v, 0))),
  radians: ([x]) => (num(x, 0) * Math.PI) / 180,
  degrees: ([x]) => (num(x, 0) * 180) / Math.PI,
};

const BUILTINS: Record<string, Value> = {
  abs: ([x]) => Math.abs(num(x, 0)),
  min: (a) => Math.min(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map((v) => num(v, 0))),
  max: (a) => Math.max(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map((v) => num(v, 0))),
  round: ([x, n]) => {
    const f = 10 ** (typeof n === "number" ? n : 0);
    return Math.round(num(x, 0) * f) / f;
  },
  len: ([x]) => (Array.isArray(x) || typeof x === "string" ? x.length : 0),
  float: ([x]) => num(x, 0),
  int: ([x]) => Math.trunc(num(x, 0)),
  bool: ([x]) => truthy(x ?? null),
  list: ([x]) => (Array.isArray(x) ? [...x] : []),
  math: MATH,
};

function num(v: Value | undefined, line: number): number {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  throw new ProgramError(`expected a number, got ${JSON.stringify(v ?? null)}`, line);
}

function truthy(v: Value): boolean {
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "string") return v.length > 0;
  return Boolean(v);
}

function isGen(v: unknown): v is Generator<void, Value> {
  return typeof v === "object" && v !== null && typeof (v as Generator).next === "function";
}

/** The running program's state: the line being executed, the variables. */
export interface Run {
  line: number;
  vars: Record<string, Value>;
}

/** Execute a parsed program with these API names (plus `task`). A generator: it yields whenever
 * an API call is waiting for physics; `run.line` is the statement being executed. */
export function* execute(
  prog: Stmt[],
  api: Record<string, Value>,
  run: Run,
): Generator<void, void> {
  run.vars = { ...api, ...run.vars };
  yield* block(prog, run);
}

function* block(body: Stmt[], run: Run): Generator<void, void> {
  for (const s of body) {
    run.line = s.line;
    if (s.k === "assign") {
      const v = yield* evaluate(s.value, run, s.line);
      if (s.targets.length === 1) run.vars[s.targets[0] ?? ""] = v;
      else {
        if (!Array.isArray(v) || v.length !== s.targets.length)
          throw new ProgramError(`cannot unpack into ${s.targets.length} names`, s.line);
        s.targets.forEach((n, i) => {
          run.vars[n] = v[i] ?? null;
        });
      }
    } else if (s.k === "expr") {
      yield* evaluate(s.value, run, s.line);
    } else {
      for (const b of s.branches) {
        if (b.cond === null || truthy(yield* evaluate(b.cond, run, s.line))) {
          yield* block(b.body, run);
          break;
        }
      }
    }
  }
}

function* evaluate(e: Expr, run: Run, line: number): Generator<void, Value> {
  switch (e.k) {
    case "num":
    case "str":
    case "const":
      return e.v;
    case "name": {
      if (e.id in run.vars) return run.vars[e.id] as Value;
      if (e.id in BUILTINS) return BUILTINS[e.id] as Value;
      throw new ProgramError(`'${e.id}' is not defined`, line);
    }
    case "list": {
      const out: Value[] = [];
      for (const it of e.items) out.push(yield* evaluate(it, run, line));
      return out;
    }
    case "sub": {
      const o = yield* evaluate(e.obj, run, line);
      const i = yield* evaluate(e.index, run, line);
      if (Array.isArray(o) && typeof i === "number") {
        const v = o[i < 0 ? o.length + i : i];
        if (v === undefined) throw new ProgramError(`index ${i} out of range`, line);
        return v;
      }
      if (o && typeof o === "object" && !Array.isArray(o) && typeof i === "string") {
        if (!(i in o)) throw new ProgramError(`no key '${i}'`, line);
        return (o as Record<string, Value>)[i] as Value;
      }
      throw new ProgramError("cannot index this value", line);
    }
    case "attr": {
      const o = yield* evaluate(e.obj, run, line);
      if (o !== MATH) throw new ProgramError(`attribute '.${e.name}' is not allowed`, line);
      if (!(e.name in MATH)) throw new ProgramError(`math has no '${e.name}'`, line);
      return MATH[e.name] as Value;
    }
    case "call": {
      const fn = yield* evaluate(e.fn, run, line);
      if (typeof fn !== "function") throw new ProgramError("not a function", line);
      const args: Value[] = [];
      for (const a of e.args) args.push(yield* evaluate(a, run, line));
      const kwargs: Record<string, Value> = {};
      for (const [k, a] of e.kwargs) kwargs[k] = yield* evaluate(a, run, line);
      const r = fn(args, kwargs);
      return isGen(r) ? yield* r : r;
    }
    case "un": {
      const v = yield* evaluate(e.e, run, line);
      return e.op === "not" ? !truthy(v) : -num(v, line);
    }
    case "bin": {
      if (e.op === "and") {
        const a = yield* evaluate(e.a, run, line);
        return truthy(a) ? yield* evaluate(e.b, run, line) : a;
      }
      if (e.op === "or") {
        const a = yield* evaluate(e.a, run, line);
        return truthy(a) ? a : yield* evaluate(e.b, run, line);
      }
      const a = yield* evaluate(e.a, run, line);
      const b = yield* evaluate(e.b, run, line);
      if (e.op === "==") return JSON.stringify(a) === JSON.stringify(b);
      if (e.op === "!=") return JSON.stringify(a) !== JSON.stringify(b);
      if (e.op === "+" && Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
      if (e.op === "+" && typeof a === "string" && typeof b === "string") return a + b;
      const x = num(a, line);
      const y = num(b, line);
      switch (e.op) {
        case "+":
          return x + y;
        case "-":
          return x - y;
        case "*":
          return x * y;
        case "/":
          if (y === 0) throw new ProgramError("division by zero", line);
          return x / y;
        case "<":
          return x < y;
        case ">":
          return x > y;
        case "<=":
          return x <= y;
        default:
          return x >= y;
      }
    }
  }
}
