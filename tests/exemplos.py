"""Webhooks de exemplo: A e B vêm do Anexo E; C é fictício."""

WEBHOOK_A = {
    "event": "PURCHASE_APPROVED",
    "data": {
        "transaction": "V005",
        "approved_at": "2026-11-23T14:02:11-03:00",
        "product": {"offer_name": "Oferta Janeiro"},
        "buyer": {"name": "Elisa Rocha", "email": "Elisa.Rocha@exemplo.com ", "phone": "+5541999990005"},
    },
}
WEBHOOK_B = {
    "tipo": "reembolso",
    "id_venda": "V010",
    "data_evento": "28/11/2026 10:15",
    "oferta": "Programa Anual",
    "cliente": {"nome": "Julia Ramos", "email": "julia.ramos@exemplo.com", "telefone": "41999990010"},
}
WEBHOOK_C = {
    "order_id": "V013",
    "status": "paid",
    "event_time": "2026-12-15T01:30:00Z",
    "item_name": "Programa Anual",
    "amount_cents": 149700,
    "customer_name": "Nina Castro",
    "customer_email": "NINA.castro@exemplo.com",
    "customer_phone": "(41) 99999-0013",
}
