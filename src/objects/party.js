import { Game_Battler } from "./battler.js";

/**
 * @class Game_Party
 * @description Manages the party, inventory, and gold.
 */
export class Game_Party {
  /**
   * Creates a new Game_Party instance.
   */
  constructor() {
    /**
     * Maximum number of party members.
     * @type {number}
     */
    this.MAX_MEMBERS = 24;

    /**
     * The slots for party members. Can contain nulls.
     * @type {Array<Game_Battler|null>}
     */
    this.slots = new Array(this.MAX_MEMBERS).fill(null);

    /**
     * The party's gold.
     * @type {number}
     */
    this.gold = 0;

    /**
     * The party's inventory.
     * @type {Array}
     */
    this.inventory = [];

    /**
     * Narrative flags for quests and events.
     * @type {Object}
     */
    this.storyFlags = {};

    /**
     * Narrative variables for counters and values.
     * @type {Object}
     */
    this.variables = {};

    /**
     * Learned codex words.
     * @type {Array<string>}
     */
    this.knownWords = [];

  }

  /**
   * Gets the Summoner (Commander), who occupies the fixed 5th slot (index 4).
   * @type {Game_Battler|null}
   */
  get summoner() {
      return this.slots[4];
  }

  /**
   * Gets the list of active (non-null) members.
   * Includes the Summoner if present.
   * @type {Game_Battler[]}
   */
  get members() {
      return this.slots.filter(m => m !== null);
  }

  /**
   * Gets the active party members (Slots 0-3 + Summoner at 4).
   * @type {Game_Battler[]}
   */
  get activeMembers() {
      // Changed from slice(0, 4) to slice(0, 5) to include Summoner
      return this.slots.slice(0, 5).filter(m => m !== null);
  }

  get reserveMembers() {
      return this.slots.slice(5).filter(m => m !== null);
  }

  /**
   * Average level of all current party members (rounded down).
   * @type {number}
   */
  get averageLevel() {
      const members = this.members;
      if (members.length === 0) return 1;
      const sum = members.reduce((acc, m) => acc + (m.level || 1), 0);
      return Math.max(1, Math.floor(sum / members.length));
  }

  /**
   * Checks for party members with 0 HP and handles permadeath or rebirth traits.
   * @returns {Array<Object>} List of events (e.g., { type: 'DEATH', member: ... }, { type: 'REBIRTH', member: ... })
   */
  checkDeaths() {
      const events = [];

      // Check Summoner Death
      if (this.summoner && this.summoner.hp <= 0) {
          events.push({ type: 'GAME_OVER', member: this.summoner });
          // Typically we can return early, but maybe we want to process other deaths for log consistency?
          // Since it's game over, it might not matter.
      }

      const members = [...this.members];

      for (const member of members) {
          // Skip Summoner in this loop to avoid duplicate processing or accidental removal
          if (member === this.summoner) continue;

          if (member.hp <= 0) {
              const permadeathTraits = member.traits.filter(t => t.code === 'ON_PERMADEATH');

              if (permadeathTraits.length > 0) {
                   const heal = Math.floor(member.maxHp * 0.2) || 1;
                   member.hp = heal;

                   const oldLevel = member.level;
                   const levelsLost = 2;
                   member.level = Math.max(1, member.level - levelsLost);

                   if (member.level < oldLevel) {
                       const lost = oldLevel - member.level;
                       member._baseMaxHp = Math.max(1, member._baseMaxHp - (lost * 3));
                       member.xp = 0;
                   }

                   if (member.hp > member.maxHp) member.hp = member.maxHp;

                   events.push({ type: 'REBIRTH', member });
              } else {
                  this.removeMember(member);
                  events.push({ type: 'DEATH', member });
              }
          }
      }
      return events;
  }

  /**
   * Initializes the party members based on starting data.
   * @param {Object} dataManager - The content loader.
   */
  createInitialMembers(dataManager) {
    const { startingParty, actors, items } = dataManager;

    this.slots.fill(null);
    this.variables = {};
    this.storyFlags = {};
    this.knownWords = [];
    this.gold = startingParty.getGold();
    this.inventory = startingParty.getInventory(items);

    const memberConfigs = startingParty.getMembers(actors);
    const initialMembers = memberConfigs.map(config => {
      const actorData = actors.find(a => a.id === config.id);
      if (!actorData) {
        console.error(`Actor data not found for ID: ${config.id}`);
        return null;
      }
      return Game_Battler.create(actorData, config.level);
    }).filter(member => member !== null);

    // Place initial members in slots 0-3, then 5+
    let slotIndex = 0;
    initialMembers.forEach((m) => {
        if (slotIndex === 4) slotIndex++; // Skip Summoner slot
        if (slotIndex < this.MAX_MEMBERS) {
            this.slots[slotIndex] = m;
            slotIndex++;
        }
    });

    // Initialize Summoner in Slot 4
    const summonerData = actors.find(a => a.id === 'summoner');
    let summoner;
    if (summonerData) {
        summoner = Game_Battler.create(summonerData, 1);
    } else {
        console.warn("Summoner data not found in actors.json. Creating default.");
        summoner = new Game_Battler({
            id: 'summoner',
            name: 'Commander',
            maxHp: 50,
            maxMp: 100,
            level: 1,
            role: 'Summoner',
            traits: []
        });
    }
    this.slots[4] = summoner;
  }

  stepMpCost(isSafe) {
      return isSafe || !this.summoner ? 0 : this.activeMembers.length;
  }

  /**
   * Handles map steps. Drains MP and applies Weakened effects.
   * Directly modifies HP/MP (bypassing EffectSystem) for map mechanics.
   * @param {boolean} [isSafe=false] - If true, prevents MP drain and removes weakened state.
   * @returns {Array} List of events (e.g. damage logs).
   */
  onStep(isSafe = false) {
      const events = [];

      if (!this.summoner) return events;
      this.summoner.mp = Math.max(0, this.summoner.mp - this.stepMpCost(isSafe));

      // Check Weakened State
      if (this.summoner.mp === 0 && !isSafe) {
          // Apply Weakened State if not already applied
          this.activeMembers.forEach(m => {
              if (!m.isStateAffected('weakened')) {
                  m.addState('weakened');
                  events.push({ type: 'text', msg: `${m.name} is weakened!` });
              }
              // HP Drain
              const damage = Math.max(1, Math.floor(m.maxHp * 0.05));
              m.hp = Math.max(0, m.hp - damage);
              // events.push({ type: 'damage', target: m, value: damage }); // Too spammy for map?
          });
      } else {
          // Remove Weakened State if applied (either recovered MP or entered Safe Zone)
          this.activeMembers.forEach(m => {
              if (m.isStateAffected('weakened')) {
                  m.removeState('weakened');
                  events.push({ type: 'text', msg: `${m.name} recovered strength.` });
              }
          });
      }

      return events;
  }

  /**
   * Adds a member to the first available slot (skipping index 4).
   * @param {Game_Battler} battler - The battler to add.
   * @returns {boolean} True if added, false if party is full.
   */
  addMember(battler) {
      let index = this.slots.indexOf(null);

      // If found index is 4 (Summoner slot), find next null
      if (index === 4) {
          index = this.slots.indexOf(null, 5);
      }

      if (index === -1) return false;
      this.slots[index] = battler;
      return true;
  }

  /**
   * Removes a member from the party (sets slot to null).
   * @param {Game_Battler} battler - The battler to remove.
   * @returns {boolean} True if removed.
   */
  removeMember(battler) {
      const index = this.slots.indexOf(battler);
      if (index === -1) return false;
      this.slots[index] = null;
      return true;
  }

  /**
   * Replaces a member at a specific index.
   * @param {number} index - The slot index.
   * @param {Game_Battler} battler - The new battler.
   * @returns {boolean} True if successful.
   */
  replaceMember(index, battler) {
      if (index >= 0 && index < this.MAX_MEMBERS) {
          this.slots[index] = battler;
          return true;
      }
      return false;
  }

  /**
   * Checks if there is space in the party (excluding fixed Summoner slot 4).
   * @returns {boolean}
   */
  hasEmptySlot() {
      return this.slots.some((slot, idx) => idx !== 4 && slot === null);
  }

  /**
   * Checks whether the inventory contains a given item id.
   * @param {string} itemId
   * @param {number} [qty=1]
   * @returns {boolean}
   */
  hasItem(itemId, qty = 1) {
      let remaining = qty;
      for (const item of this.inventory) {
          if (item.id === itemId) {
              remaining--;
              if (remaining <= 0) return true;
          }
      }
      return false;
  }

  /**
   * Removes instances of an item by id.
   * @param {string} itemId
   * @param {number} [qty=1]
   */
  removeItemById(itemId, qty = 1) {
      let remaining = qty;
      this.inventory = this.inventory.filter(item => {
          if (item.id === itemId && remaining > 0) {
              remaining--;
              return false;
          }
          return true;
      });
  }

  /**
   * Adds an item definition to the inventory.
   * @param {Object} itemDef
   * @param {number} [qty=1]
   */
  addItem(itemDef, qty = 1) {
      for (let i = 0; i < qty; i++) {
          this.inventory.push({ ...itemDef });
      }
  }

  /**
   * Reorders a party member/slot from one index to another.
   * Prevent moving index 4 (Summoner).
   * @param {number} fromIndex - The current index of the member.
   * @param {number} toIndex - The target index.
   * @returns {boolean} True if successful.
   */
  reorderMembers(fromIndex, toIndex) {
      if (fromIndex < 0 || fromIndex >= this.MAX_MEMBERS) return false;
      if (toIndex < 0 || toIndex >= this.MAX_MEMBERS) return false;

      if (fromIndex === 4 || toIndex === 4) return false; // Locked slot

      const temp = this.slots[fromIndex];
      this.slots[fromIndex] = this.slots[toIndex];
      this.slots[toIndex] = temp;
      return true;
  }


  /**
   * Sets a narrative variable.
   * @param {string} key - The variable name.
   * @param {number|string} value - The value.
   */
  setVariable(key, value) {
      this.variables[key] = value;
  }

  /**
   * Gets a narrative variable.
   * @param {string} key - The variable name.
   * @returns {number|string|undefined} The value.
   */
  getVariable(key) {
      return this.variables[key];
  }

  /**
   * Modifies a numeric narrative variable.
   * @param {string} key - The variable name.
   * @param {string} operation - 'add', 'sub', 'mul', 'div', 'set'.
   * @param {number} value - The operand.
   */
  modifyVariable(key, operation, value) {
      let current = this.variables[key];
      // Initialize if undefined and operation is math
      if (current === undefined && operation !== 'set') {
          current = 0;
      }

      switch (operation) {
          case 'add':
              this.variables[key] = current + value;
              break;
          case 'sub':
              this.variables[key] = current - value;
              break;
          case 'mul':
              this.variables[key] = current * value;
              break;
          case 'div':
              if (value !== 0) {
                  this.variables[key] = Math.floor(current / value);
              }
              break;
          case 'set':
              this.variables[key] = value;
              break;
          default:
              console.warn(`Game_Party: Unknown modify operation '${operation}'`);
      }
  }

  /**
   * Equips an item to a member, handling swaps and inventory updates.
   * @param {Game_Battler} member - The member to equip.
   * @param {Object} item - The item to equip (can be null to unequip).
   * @returns {Object} { success: boolean, msg: string }
   */
  equipItem(member, item) {
      if (!item) {
          if (member.equipmentItem) {
              this.inventory.push(member.equipmentItem);
          }
          member.equipmentItem = null;
          member.hp = Math.min(member.hp, member.maxHp);
          return { success: true, msg: `${member.name} unequipped item.` };
      } else if (item.equippedMember) {
          const otherMember = item.equippedMember;
          const heldItem = otherMember.equipmentItem;
          if (!heldItem || heldItem.id !== item.id || !this.slots.includes(otherMember)) {
              return { success: false, msg: "Equipment selection has changed." };
          }
          otherMember.equipmentItem = member.equipmentItem;
          member.equipmentItem = heldItem;
          member.hp = Math.min(member.hp, member.maxHp);
          otherMember.hp = Math.min(otherMember.hp, otherMember.maxHp);
          return { success: true, msg: `${member.name} swapped ${item.name} with ${otherMember.name}.` };
      } else {
          const invIndex = this.inventory.findIndex((i) => i.id === item.id);
          if (invIndex === -1) {
              return { success: false, msg: "Item is no longer in inventory." };
          }
          const [realItem] = this.inventory.splice(invIndex, 1);
          if (member.equipmentItem) {
              this.inventory.push(member.equipmentItem);
          }
          member.equipmentItem = realItem;
          member.hp = Math.min(member.hp, member.maxHp);
          return { success: true, msg: `${member.name} equipped ${realItem.name}.` };
      }
  }
}
