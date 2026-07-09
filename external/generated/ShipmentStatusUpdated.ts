
class ShipmentStatusUpdated {
  private _shipmentId?: string;
  private _reservedStatus?: string;
  private _updatedAt?: string;
  private _additionalProperties?: Map<string, any>;

  constructor(input: {
    shipmentId?: string,
    reservedStatus?: string,
    updatedAt?: string,
    additionalProperties?: Map<string, any>,
  }) {
    this._shipmentId = input.shipmentId;
    this._reservedStatus = input.reservedStatus;
    this._updatedAt = input.updatedAt;
    this._additionalProperties = input.additionalProperties;
  }

  get shipmentId(): string | undefined { return this._shipmentId; }
  set shipmentId(shipmentId: string | undefined) { this._shipmentId = shipmentId; }

  get reservedStatus(): string | undefined { return this._reservedStatus; }
  set reservedStatus(reservedStatus: string | undefined) { this._reservedStatus = reservedStatus; }

  get updatedAt(): string | undefined { return this._updatedAt; }
  set updatedAt(updatedAt: string | undefined) { this._updatedAt = updatedAt; }

  get additionalProperties(): Map<string, any> | undefined { return this._additionalProperties; }
  set additionalProperties(additionalProperties: Map<string, any> | undefined) { this._additionalProperties = additionalProperties; }
}
export default ShipmentStatusUpdated;
