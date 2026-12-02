// Dataseal.js - define typed schema's via Class ctor
// classes opt-in automatically...

class Schema {
  static blueprints = new WeakMap();
  static templates = new WeakMap();

  static set $(ClassRef) {
    if (!this.blueprints.has(this)) {
      this.blueprints.set(this, ClassRef);
    } else {
      throw new Error("Cannot mutate seal");
    }
  }

  static get $() {
    // Auto-seal on first access if this subclass defines its own constructor
    if (
      !this.blueprints.has(this) &&
      Object.getPrototypeOf(this) !== Function.prototype &&
      Object.hasOwn(this.prototype, "constructor")
    ) {
      this.$ = this;
    }

    const BlueprintClass = this.blueprints.get(this);
    return BlueprintClass
      ? Reflect.construct(BlueprintClass, [], Object)
      : undefined;
  }

  // Get the blueprint as Class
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
      this.templates.set(this, Object.assign({}, ...chain));
    }
    return this.templates.get(this);
  }

  constructor(options = {}) {
    // 1. Factory mode: new.target is the root class right below Function.prototype
    // or just: if (new.target === Object) {
    if (Object.getPrototypeOf(new.target) === Function.prototype) {
      Object.assign(this, options);
      return;
    }

    // 2. Normal instantiation (triggers lazy sealing & chain composition)
    Object.assign(this, new.target.default, options);
  }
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
