import { useEffect, useLayoutEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { PaymentAllocationViewProps, PaymentCreateAllocationProps } from "@/components/ledger/payment-contributions";
import { apiRequest } from "@/lib/queryClient";
import { prepareWithholdingAllocation, withholdingTotal, type WithholdingUpload } from "./withholding-allocation";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function PaymentCreateAllocation({
  eaId, entityType, customAllocation, onCustomAllocationChange, registerPreparation,
}: PaymentCreateAllocationProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const { data: uploads = [], isError } = useQuery<WithholdingUpload[]>({
    queryKey: ["/api/sitespecific/bao/withholding-uploads", { eaId }],
    queryFn: () => apiRequest("GET", `/api/sitespecific/bao/withholding-uploads?eaId=${encodeURIComponent(eaId || "")}`),
    enabled: !!eaId && entityType === "employer",
    retry: false,
  });
  useLayoutEffect(() => () => onCustomAllocationChange(false), [onCustomAllocationChange]);
  useEffect(() => {
    if (!customAllocation) return;
    return registerPreparation("sitespecific.bao.withholding-allocation", {
      prepareData: data => prepareWithholdingAllocation(data, selectedIds, uploads),
    });
  }, [customAllocation, registerPreparation, selectedIds, uploads]);

  if (entityType !== "employer") return null;
  return <>
    {isError && <p role="alert" className="text-sm text-destructive">Could not load withholding uploads.</p>}
    {uploads.length > 0 && <div className="space-y-2">
      <Label>Allocation Method</Label>
      <RadioGroup value={customAllocation ? "uploadSource" : "statement"}
        onValueChange={value => onCustomAllocationChange(value === "uploadSource")} className="flex gap-6">
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="statement" id="alloc-statement" data-testid="radio-alloc-statement" />
          <Label htmlFor="alloc-statement" className="font-normal">Statement</Label>
        </div>
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="uploadSource" id="alloc-upload-source" data-testid="radio-alloc-upload-source" />
          <Label htmlFor="alloc-upload-source" className="font-normal">Upload source</Label>
        </div>
      </RadioGroup>
    </div>}
    {customAllocation && <div className="space-y-2 rounded-md border p-4">
      <Label>Hours Uploads (employee withholding)</Label>
      <p className="text-sm text-muted-foreground">
        Select the upload(s) this payment covers. The payment amount must exactly
        equal the selected uploads' total withholding; each worker's share is
        credited to their ledger when the payment clears.
      </p>
      <div className="space-y-2">
        {uploads.map(upload => <div key={upload.wizardId} className="flex items-center gap-3">
          <Checkbox id={`upload-${upload.wizardId}`} data-testid={`checkbox-upload-${upload.wizardId}`}
            checked={selectedIds.includes(upload.wizardId)}
            onCheckedChange={checked => setSelectedIds(previous => checked === true
              ? [...new Set([...previous, upload.wizardId])] : previous.filter(id => id !== upload.wizardId))} />
          <Label htmlFor={`upload-${upload.wizardId}`} className="font-normal">
            {MONTH_NAMES[upload.month - 1]} {upload.year} — ${upload.totalAmount}
            {" "}({upload.allocationCount} worker{upload.allocationCount === 1 ? "" : "s"})
          </Label>
        </div>)}
      </div>
      {selectedIds.length > 0 && <p className="text-sm font-medium" data-testid="text-uploads-total">
        Selected total: ${withholdingTotal(selectedIds, uploads)}
      </p>}
    </div>}
  </>;
}

export function PaymentAllocationOrigin({ paymentDetails, onCustomAllocationChange }: PaymentAllocationViewProps) {
  const details = paymentDetails && typeof paymentDetails === "object"
    ? paymentDetails as Record<string, unknown> : undefined;
  const source = details?.baoUploadSource as { wizardIds?: string[] } | undefined;
  const owned = Boolean(source);
  useLayoutEffect(() => {
    if (!owned) return;
    onCustomAllocationChange(true);
    return () => onCustomAllocationChange(false);
  }, [owned, onCustomAllocationChange]);
  if (!owned) return null;
  return <div className="rounded-md border p-4 space-y-1" data-testid="text-upload-source-info">
    <p className="text-sm font-medium">Upload source allocation</p>
    <p className="text-sm text-muted-foreground">
      This payment is allocated from BAO hours upload withholding
      ({source?.wizardIds?.length || 0} upload(s)).
      Worker credits are created when the payment clears and reversed when it is voided.
      The upload selection cannot be changed here.
    </p>
  </div>;
}
