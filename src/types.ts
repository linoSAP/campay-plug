
export interface CamPayConfig {
    username: string;
    password: string;
    environment: 'DEV' | 'PROD';
}

export interface CollectParams {
    amount: string | number;
    currency: 'XAF';
    from: string;
    description: string;
    external_reference?: string;
}

export interface InitCollectResponse {
    reference: string;
    ussd_code: string;
    operator: string;
}

export interface CollectResponse {
    reference: string;
    external_reference: string;
    status: "SUCCESSFUL" | "FAILED";
    amount: number;
    currency: string;
    operator: "MTN" | "ORANGE";
    code: string;
    operator_reference: string;
}

export interface TransactionStatusResponse {
    reference: string;
    external_reference?: string;
    status: "PENDING" | "SUCCESSFUL" | "FAILED";
    amount: number;
    currency: "XAF";
    operator: "MTN" | "ORANGE";
    operator_reference?: string;
}

export interface PaymentLinkResponse {
    link: string;             
    reference: string;        
}

export interface PaymentLinkParams {
    amount: string | number;
    currency: 'XAF';
    description?: string;
    external_reference?: string;
    redirect_url?: string;
    failure_redirect_url?: string;
}
