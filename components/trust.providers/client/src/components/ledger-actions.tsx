import { Link } from "wouter";
import { Button } from "@/components/ui/button";

export function ProviderParticipantAction({ entityType, entityId, eaId }: {
  entityType: string; entityId: string; eaId: string;
}) {
  if (entityType !== "trust_provider") return null;
  return <Link href={`/trust/provider/${entityId}`}>
    <Button variant="ghost" size="sm" className="h-8 px-2"
      title={`View ${entityType}`} data-testid={`button-link-entity-${eaId}`}>
      Participant
    </Button>
  </Link>;
}

export function ProviderReferenceAction({ referenceType, referenceId, transactionId, modal = false }: {
  referenceType: string | null; referenceId: string | null; transactionId: string; modal?: boolean;
}) {
  if (referenceType !== "trustProvider" || !referenceId) return null;
  return <Link href={`/trust/provider/${referenceId}`}>
    {modal
      ? <Button variant="outline" data-testid="modal-button-view-reference">View Reference</Button>
      : <Button variant="ghost" size="sm" className="h-8 px-2"
          title={`View ${referenceType}`} data-testid={`button-link-reference-${transactionId}`}>Ref</Button>}
  </Link>;
}
