
class OrderPlaced {
  private _orderId?: number;
  private _customerId?: string;
  private _totalAmount?: number;
  private _currency?: string;
  private _additionalProperties?: Map<string, any>;

  constructor(input: {
    orderId?: number,
    customerId?: string,
    totalAmount?: number,
    currency?: string,
    additionalProperties?: Map<string, any>,
  }) {
    this._orderId = input.orderId;
    this._customerId = input.customerId;
    this._totalAmount = input.totalAmount;
    this._currency = input.currency;
    this._additionalProperties = input.additionalProperties;
  }

  get orderId(): number | undefined { return this._orderId; }
  set orderId(orderId: number | undefined) { this._orderId = orderId; }

  get customerId(): string | undefined { return this._customerId; }
  set customerId(customerId: string | undefined) { this._customerId = customerId; }

  get totalAmount(): number | undefined { return this._totalAmount; }
  set totalAmount(totalAmount: number | undefined) { this._totalAmount = totalAmount; }

  get currency(): string | undefined { return this._currency; }
  set currency(currency: string | undefined) { this._currency = currency; }

  get additionalProperties(): Map<string, any> | undefined { return this._additionalProperties; }
  set additionalProperties(additionalProperties: Map<string, any> | undefined) { this._additionalProperties = additionalProperties; }
}
export default OrderPlaced;
