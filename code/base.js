// Dataseal.js - define typed schema's via Class ctor
// classes opt-in automatically...

class Schema {
  static #blueprints = new WeakMap();
  static #templates = new WeakMap();
  static #probing = false;

  static set $(ClassRef) {
    if (!Schema.#blueprints.has(this)) {
      Schema.#blueprints.set(this, ClassRef);
    } else {
      throw new Error(`Cannot mutate ${ClassRef.name} seal`);
    }
  }

  static get $() {
    if (!Schema.#blueprints.has(this)) {
      this.$ = this;
    }

    const BlueprintClass = Schema.#blueprints.get(this);
    if (!BlueprintClass) return undefined;

    try {
      Schema.#probing = true;
      return Reflect.construct(BlueprintClass, [], Object);
    } finally {
      Schema.#probing = null;
    }
  }

  // Recursive compiler: Blueprint Node -> Factory Function () => BaseValue
  static #compileFactory(node, isRoot = false) {
    // 1. Any constructible type (String, Number, Boolean, Date, Map, Schema subclasses, unknown classes)
    if (typeof node === "function") {
      if (node === BigInt) return () => 0n;
      if (node === Symbol) return () => Symbol();
      if (node === String || node === Number || node === Boolean) {
        return () => new node().valueOf();
      }
      return () => new node(); // Handles Date, Map, Set, custom classes, nested Schema subclasses
    }

    // 2. Array literal blueprint (e.g., [String], [Relation], [{ type: String }])
    // Note: Keep item factories for future .push() / validation hooks
    if (Array.isArray(node)) {
      const itemFactories = node.map((item) => Schema.#compileFactory(item,false)());
      return () => []
    }

    // 3. Nested Schema subclasses -> Delegate to their compiled factory
    // still needed?
    if (typeof node === "function" && node.prototype instanceof Schema) {
      return () => node.default;
    }

    // 5. Plain object blueprints -> Build property descriptors with getters/setters
    if (node && typeof node === "object") {
      const compiledEntries = Object.entries(node).map(([key, spec]) => [
        key,
        Schema.#compileFactory(spec, false), // Child nodes are NOT root
        spec
      ]);

      const isPlainObject = (obj) =>
        obj !== null && typeof obj === "object" && Object.getPrototypeOf(obj) === Object.prototype;

      const buildDescriptors = () => {
        const descriptors = {};
        for (const [key, valueFactory, spec] of compiledEntries) {
          let ver = 0
          let val = valueFactory();
          descriptors[key] = {
            enumerable: true,
            configurable: false,
            get() {
              return val;
            },
            set(v) {
              if(v === spec ||
                typeof spec === 'function' && typeof v === 'function'
                // || typeof v[Symbol.iterator] === 'function'
              ) return

              // If `val` is a nested schema object and `v` is a plain object,
              // assign keys into `val` so nested setters trigger & `preventExtensions` is respected!
              if (isPlainObject(val) && isPlainObject(v)) {
                for (const k of Object.keys(v)) {
                  if (k === "__proto__" || k === "constructor") continue;
                  if (k in val) {
                    val[k] = v[k]; // Triggers `oi` setter!
                  }
                }
                return;
              }
              val = v;
            }
          };

        }
        return descriptors;
      };

      // Root returns raw descriptors for `Object.defineProperties(this, ...)`
      // Nested nodes materialize into a real, sealed object with those descriptors
      const builder = isRoot
        ? buildDescriptors
        : () =>
            Object.preventExtensions(
              Object.defineProperties({}, buildDescriptors())
            );


      return builder
    }

    // 6. Concrete literal defaults (e.g., age: 18, role: "guest")
    return () => node;
  }

  static get default() {
    if (!Schema.#templates.has(this)) {
      const parent = Object.getPrototypeOf(this);
      const hasParentSchema = parent?.prototype instanceof Schema;

      // 1. Trigger/retrieve the parent class's already-compiled factory (recursive up the chain)
      if (hasParentSchema && !Schema.#templates.has(parent)) {
        void parent.default; // Ensures parent's factory is compiled & cached once
      }
      const parentFactory = hasParentSchema
        ? Schema.#templates.get(parent)
        : null;

      // 2. Compile ONLY this class's own local blueprint (`this.$`)
      const ownFactory = Schema.#compileFactory(this.$, true);

      // 3. Compose: invoke parent's compiled factory + own compiled factory
      const composedFactory = parentFactory
        ? () => Object.assign(parentFactory(), ownFactory())
        : ownFactory;

      Schema.#templates.set(this, composedFactory);
    }
    return Schema.#templates.get(this)();
  }

  constructor(options) {

    if (Schema.#probing) {
      Object.assign(this, options);
      Object.preventExtensions(this)
      return;
    }

    // Copies fresh getter/setter descriptors directly onto `this`
    Object.defineProperties(this, new.target.default)
    // here we seem to only apply top-level..?

    if (Schema.#probing === null) {

      // Safe assignment: triggers the newly defined setters & blocks __proto__ pollution
      if (options && typeof options === "object") {
        for (const key of Object.keys(options)) {
          if (key === "__proto__" || key === "constructor") continue;
          if (key in this) {
            this[key] = options[key];
          }
        }
      }

      Object.preventExtensions(this);
    }
  }
}

class User extends Schema {

  // to do:
  // - [x] partial witness function (witness(T)) that produces a canonical inhabitant
  // - [ ] [open] leave uninhabited or negative types unwitnessed -> when complex types land

  // to do: allow lazy default factories inside schema definitions (e.g. createdAt: () => new Date())
  // needs to distinguish blueprint factories from runtime values
  
  constructor(
    options = {
      test: {value:Number},
      profile: {avatar: String},
      bio: String,
      age: Number,
      role: String,
      relations: [Relation],
      skills: [String],
    }
  ) {
    super(options);
  }
}

class Relation extends Schema {

  constructor(
    options = {
      type: String, age: Number, AOC: [Object], meta: [{}]
    }
  ) {
    super(options)
  }
}

class Admin extends User {

  #timestamp

  // defer => in case we need impure or computed properties:
  // when colliding with a typed constructor field
  // static computed = { timestamp: (s) => s.timestamp ?? ~~performance.now() };

  constructor(
    options = {
      permissions: [String],
      // relations: null, // loose narrow => can be freely reassigned
      // relations: [undefined], // narrow inside container => still allows undefined to be pushed
      relations: undefined, // strict narrow => cannot be reassigned
      // nested:{...User.$}, // ==> if you need mixing... then what?
    }
  ) {
    super(options);

    // insight: let class impurities live in #private fields
    this.#timestamp = ~~performance.now()

  }
}

class System extends Admin {
  constructor(
    options = {
      rootPrivilege: Boolean
    }
  ) {
    super(options)
  }
}

// Javascript is the userland DSL
// but what if we need to revalidate?
// - [ ] likely move DSL into .test(), .check() .validate() or set min/max() {} method that is called on schema mutations/transactions/etc.

class Range extends Schema {
  constructor(options = { min: Number, max: Number }) {
    super(options);
    // Skip the domain check during probing (where min/max are the
    // Number constructor, not numbers).
    if (typeof this.min === "number" && this.max <= this.min) {
      throw new RangeError("Range: max must exceed min");
    }
  }
}
