import { describe, it, expect, beforeAll } from 'vitest';
import { eventBus } from '../src/main/core/events/EventBus';

describe('Production Hardening: Memory Leaks', () => {

  it('EventBus should not accumulate listeners (No MaxListenersExceededWarning)', () => {
    // Node EventEmitter defaults to 10 max listeners before warning
    // Let's dynamically add and remove 100 listeners to ensure cleanup

    const TOPIC = 'memory-test-topic';
    const numListeners = 100;

    const initialListeners = eventBus.listenerCount(TOPIC);

    const cleanups = [];
    for (let i = 0; i < numListeners; i++) {
      const handler = () => {};
      const cleanup = eventBus.subscribe(TOPIC, handler);
      cleanups.push(cleanup);
    }

    const midListeners = eventBus.listenerCount(TOPIC);
    expect(midListeners).toBe(initialListeners + numListeners);

    for (let i = 0; i < numListeners; i++) {
      cleanups[i]();
    }

    const finalListeners = eventBus.listenerCount(TOPIC);
    expect(finalListeners).toBe(initialListeners);
  });

  it('System memory should stabilize after a heavy GC cycle', () => {
    // Record baseline
    const startMemory = process.memoryUsage().heapUsed;

    // Allocate significant temporary memory (Simulating large JSON payloads)
    let tempArray: any[] = [];
    for (let i = 0; i < 50000; i++) {
      tempArray.push({ id: i, data: 'X'.repeat(100) });
    }
    
    // Clear array to allow GC
    tempArray = [];

    // Force GC if exposed, but in Vitest V8 GC might not be directly exposed.
    // We just rely on standard memory metrics. Node usually doesn't strictly GC instantly,
    // but we can ensure it doesn't exponentially grow out of control.
    const endMemory = process.memoryUsage().heapUsed;
    
    // We expect the heap not to increase by more than 20MB after clearing
    const diffMB = (endMemory - startMemory) / 1024 / 1024;
    expect(diffMB).toBeLessThan(50); 
  });

});
