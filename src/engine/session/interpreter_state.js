
export class InterpreterState {
    constructor() {
        this.stack = [];         // Call stack for nested sequences
        this.locals = {};        // Local variables for the current scope
        this.waitMode = null;    // 'input', 'time', 'animation'
        this.waitValue = 0;      // Duration or callback
        this.activeEvent = null; // The event object being processed (context)
        this.dialogue = null;    // Resumable graph cursor { graphId, currentNodeId, history, returnStack }
    }

    /**
     * Resets the state for a new sequence.
     * @param {Array} sequence - List of commands.
     * @param {Object} event - The event context (optional).
     */
    start(sequence, event = null) {
        this.stack = [{ commands: sequence, pc: 0 }];
        this.activeEvent = event;
        this.waitMode = null;
    }

    /**
     * Pushes a new sequence onto the stack (subroutine call).
     * @param {Array} sequence - The new list of commands to execute.
     */
    push(sequence) {
        this.stack.push({ commands: sequence, pc: 0 });
    }

    get currentFrame() {
        return this.stack[this.stack.length - 1];
    }
}
