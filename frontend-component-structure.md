# Frontend Component Structure Updates (trading-form.tsx)

### Trading Form
- Uses slider controls for spread (0.1%-5%) and daily allocation
- Allocation slider supports fractional values via input field
- Dynamic step calculation based on deposited amount

To integrate manual TWAP controls, the `TradingForm` component will be enhanced with:

1. New State Hooks
```tsx
// at top of component
const [executionState, setExecutionState] = useState<'ready' | 'executing' | 'paused' | 'stopped'>('ready');
const [remainingAmount, setRemainingAmount] = useState<number>(0);
```

2. Initialize `remainingAmount` after deposit
```tsx
// after successful deposit:
setRemainingAmount(depositAmt);
setExecutionState('ready');
```

3. API Action Handlers
```tsx
const handleStart = async () => {
  const res = await fetch(`/api/execute-order/start/${depositId}`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    setExecutionState('executing');
  } else {
    toast.error(data.error);
  }
};

const handlePause = async () => {
  const res = await fetch(`/api/execute-order/pause/${depositId}`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    setExecutionState('paused');
  } else {
    toast.error(data.error);
  }
};

const handleReset = async () => {
  const res = await fetch(`/api/execute-order/reset/${depositId}`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    setExecutionState('stopped');
    setRemainingAmount(data.returnedAmount);
  } else {
    toast.error(data.error);
  }
};
```

4. Conditional Rendering of Buttons
```tsx
<div className="flex gap-2 mt-4">
  {executionState === 'ready' && (
    <Button onClick={handleStart} size="sm">Start</Button>
  )}
  {executionState === 'executing' && (
    <>
      <Button onClick={handlePause} size="sm">Pause</Button>
      <Button onClick={handleReset} size="sm">Reset</Button>
    </>
  )}
  {executionState === 'paused' && (
    <>
      <Button onClick={handleStart} size="sm">Resume</Button>
      <Button onClick={handleReset} size="sm">Reset</Button>
    </>
  )}
  {executionState === 'stopped' && (
    <Badge variant="outline">Stopped</Badge>
  )}
</div>
```

5. Display Remaining Amount and Current State
```tsx
{executionState !== 'ready' && (
  <div className="mt-2 text-sm">
    <span>State: <strong>{executionState}</strong></span>
    <span className="ml-4">Remaining: <strong>{remainingAmount}</strong></span>
  </div>
)}
```

6. Integration Notes
- `depositId` must be truthy before control buttons are enabled.
- Ensure API endpoints return consistent schema (`success`, `error`, `returnedAmount`).
- Maintain existing statusMessages & executionResults blocks below controls.