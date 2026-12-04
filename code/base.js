// Dataseal.js - define typed schema's via Class ctor
// classes opt-in automatically...

// While subset,shape,predicate, etc. will be implemented on the instance axis, it is also interesting that we can check the class axis without 'full' instantiation

class Schema {
  // to do: protect handles
  static blueprints = new WeakMap();
  static templates = new WeakMap();

  static set $(ClassRef) {
    if (!this.blueprints.has(this)) {
      this.blueprints.set(this, ClassRef);
    } else {
      throw new Error("Cannot mutate seal");
    }
  }

  // Get the blueprint as Object => no walk
  // note: Schema.$ !== Schema.$
  static get $() {
    // Auto-seal on first access if this subclass defines its own constructor
    // Beware: A logging read, or a read from a debugger or another module, (likely?) seals the class to itself if .$ is read out of order
    if (
      !this.blueprints.has(this) 
      && Object.getPrototypeOf(this) !== Function.prototype && Object.hasOwn(this.prototype, "constructor") // => redundant
    ) {
      this.$ = this;
    }

    const BlueprintClass = this.blueprints.get(this);
    return BlueprintClass
      ? Reflect.construct(BlueprintClass, [], Object)
      : undefined;
  }

  // Get the blueprint as Class => short walk
  /*static get $() {
    if (
      !this.blueprints.has(this) &&
      Object.getPrototypeOf(this) !== Function.prototype &&
      Object.hasOwn(this.prototype, "constructor")
    ) {
      this.$ = this;
    }
    const BlueprintClass = this.blueprints.get(this);
    if (!BlueprintClass) return undefined;

    // Walk to the root class right below Function.prototype
    let root = this;
    while (Object.getPrototypeOf(root) !== Function.prototype) {
      root = Object.getPrototypeOf(root);
    }

    return Reflect.construct(BlueprintClass, [], root);
  }*/

  // to do: protect default?
  static get default() {
    if (!this.templates.has(this)) {
      const chain = [];
      let current = this;
      while (current && Object.getPrototypeOf(current) !== Function.prototype) {
        const bp = current.$;
        if (bp) {
          chain.unshift(bp);
        }
        current = Object.getPrototypeOf(current);
      }
      // template can still be mutated
      this.templates.set(this, Object.assign({}, ...chain));
    }
    // Storing a compiled factory function in this.templates
    // e.g., () => ({ bio: "", age: 0, relations: [], skills: [], tags: [] }) is the ideal end-state.
    return this.templates.get(this);
  }

  constructor(options = {}) {
    // 1. Factory mode: new.target is the root class right below Function.prototype
    // or just do: if (new.target === Object) {
    // => Object.getPrototypeOf(Schema) === Function.prototype is true today only by accident
    if (Object.getPrototypeOf(new.target) === Function.prototype) {
      Object.assign(this, options);
      return;
    }

    // 2. Normal instantiation (triggers lazy sealing & chain composition)
    // => need protection against __proto__,
    // => but also > this whole mechanism will likely be swapped out, getters/setters + optional reactive hooks
    Object.assign(this, new.target.default, options);
  }
  
  // hasInstance is looked up via [[GetMethod]] per check.
  // => Keep it a stable data property, not a getter, for monomorphism.
  // => V8 will inline a stable hasInstance call; a getter defeats that.
}

class User extends Schema {
  constructor(
    options = {
      bio: String,
      age: Number,
      role: String,
      relations: [{type: String, age: Number, AOC: [Object], meta: [{}]}],
      skills: [String],
      tags: [String]
    }
  ) {
    super(options);
  }
}

class Admin extends User {
  constructor(
    options = {
      permissions: [String]
    }
  ) {
    super(options);
  }
}
